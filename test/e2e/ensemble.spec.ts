import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './support/test';
import { captureDownload, dragOutcome, saveAll } from './support/app';
import { RELEASE_TUNE, cardBoard, savedName, staveBoard, tuneOfSteps, type SavedBoard } from './support/boards';
import { contrastRatio, parseColour } from './support/colour';
import { brokenTune, pieceOf } from '../unit/broken-tunes';

/**
 * The Ensemble page (ensemble/, src/ensemble/page.ts): one piece of several parts, each part a board saved from Rhythm,
 * Pitch or Notation. Its layout: a toolbar, the piece's lanes across the page under one ruler of beats, a head at the
 * left of each lane, and one inspector for the part chosen (a sheet over the foot of a narrow window). And what is
 * done there: a part is brought in earlier or later, repeated, shown and sounded another way; the piece is played from
 * the beat on show, every part of it, one part alone, or the others without it.
 *
 * Most tests are run on the piece that was the page's example before a song took its place (src/teach/
 * arrangement-demo.ts; `example` puts it under the Example tile), which is the piece
 * set as the page's fixture (28 December 2026): a drum of four beats that repeats once, a tune on the stave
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
interface Shown {
    parts: {
        id: string; name: string; entry: { at: number; whenShorter: string; times?: number }; shown: { as: string; set?: string };
        sound: { voice: string; volume: number; muted: boolean; solo: boolean }; tonic?: number;
    }[];
    time: number | null; tempo: number; title: string; countIn: number; beat: boolean; ends?: number;
}
/** What was last given to be heard (the page's test hook): each beat it holds, when it starts, and the largest sample in it. */
interface Played { nth: number; from: number; into: number; hear: { only: string } | { without: string } | null; seconds: number; ends: number; first: number; beats: { beat: number; at: number; peak: number }[] }

/** What the page keeps the piece on show under, on this device (src/ensemble/page.ts). */
const KEPT = 'seesong.ensemble.piece';
/** ... and the pieces that another has taken the place of (New, Open), for Undo to bring back. */
const ASIDE = 'seesong.ensemble.aside';
/**
 * Open the page. It is a first visit each time, with nothing kept from the last, unless the test says it is coming
 * back (`again`): the page keeps the piece on show on the device, and a page opened again has it.
 */
async function open(page: Page, again = false): Promise<void> {
    if (!again && /^https?:/.test(page.url())) await page.evaluate((keys) => { for (const key of keys) localStorage.removeItem(key); }, [KEPT, ASIDE]);
    await page.goto(ENSEMBLE);
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
}
/** A device that keeps nothing: every write to its storage is refused, as on one that is full or has it switched off. */
const noStorage = (page: Page) => page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
});
const api = <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(([n, a]) => (window as any).__seesongTest.ensemble[n as string](...(a as unknown[])), [name, args] as const);
const piece = (page: Page) => api<Shown | null>(page, 'piece');
const cell = (page: Page, lane: number, beat: number) => api<Cell>(page, 'cell', lane, beat);
const zoomOf = (page: Page) => api<{ column: number; fitted: boolean }>(page, 'zoom');
/** Two frames on: a scroll or a change of size is drawn on the next one. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/**
 * The piece the tests are run on (src/teach/arrangement-demo.ts), opened by the Example tile: the page is told first
 * that the tile opens it, in place of the song a teacher is offered (which has tests of its own, at the end).
 */
async function example(page: Page): Promise<void> {
    await api(page, 'fixture');
    await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
    await expect(page.locator('.ens-head')).toHaveCount(4);
    await api(page, 'ready');
}
/** Bring saved boards in through the page's file chooser, as a teacher picks them. */
async function bring(page: Page, ...boards: readonly SavedBoard[]): Promise<void> {
    await page.locator('#ens input[type=file][multiple]').setInputFiles(boards.map((b) => ({ name: b.name, mimeType: 'application/json', buffer: Buffer.from(b.text) })));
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
const tempoBox = (page: Page) => page.getByLabel('Tempo', { exact: true });
/** Why a tempo is refused. */
const NO_SUCH_TEMPO = 'The tempo is a whole number of beats a minute, from 40 to 160.';
const playButton = (page: Page) => page.locator('.ens-play');
/** The piece's beats in a bar, where they are a part's own and not to be chosen: whose they are is their name. */
const barsOf = (page: Page, part: string) => page.locator('.ens-metre').getByRole('button', { name: `4 beats in a bar, as "${part}" is written`, exact: true });
/** What the part chosen is, beside its name; and which file it came from, in its settings. */
const kindOf = (page: Page) => page.locator('.ens-insp-head .ens-kind');
/** The same line as it is seen, without the words after it that are kept for a reader: '' if none of it can be. */
const kindSeen = (page: Page) => kindOf(page).evaluate((line) => line.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? [...line.childNodes].filter((n) => !(n instanceof Element && n.matches('.ens-visually-hidden'))).map((n) => n.textContent).join('').trim() : '');
/** What each head says of being heard, in the heads' order: nothing, or a reader's words, where the picture that says it to everyone else is drawn and can be seen. */
const notHeardOn = (page: Page) => page.locator('.ens-head').evaluateAll((all) => all.map((head) => {
    const tag = head.querySelector('.ens-head-tag');
    if (!tag) return '';
    const seen = [...tag.querySelectorAll('svg :is(path, rect, circle, line, polygon)')].some((shape) => { const r = shape.getBoundingClientRect(); return r.width + r.height > 4 && shape.checkVisibility({ visibilityProperty: true, opacityProperty: true }); });
    return seen ? tag.textContent! : `no picture says it (${tag.textContent})`;
}));
const fromFile = (page: Page) => page.locator('.ens-from');
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save the piece as a file' });
/** (Pressed before the sound is worked out, Play waits for it: so does this.) */
const played = async (page: Page): Promise<Played | null> => {
    await page.waitForFunction(() => !(window as any).__seesongTest.ensemble.sound().coming);
    return api<Played | null>(page, 'played');
};
/** The inspector's second line: the part's name, how it is shown and what plays it. Opened where it is put away. */
const lookAndSound = (page: Page) => inspector(page).getByRole('button', { name: 'Settings: name, look and sound' });
async function openMore(page: Page): Promise<void> {
    if ((await lookAndSound(page).getAttribute('aria-expanded')) !== 'true') await lookAndSound(page).click();
    await expect(lookAndSound(page)).toHaveAttribute('aria-expanded', 'true');
}
/**
 * What is set once for a piece (its count-in, its steady beat, where it ends): its button and its three lists, each by the
 * whole name a reader has of it (one word of it is seen). They are put away until they are asked for: opened here where
 * they are.
 */
const pieceMore = (page: Page) => page.getByRole('button', { name: 'Settings: count-in, steady beat, ending' });
const countInList = (page: Page) => page.getByRole('combobox', { name: 'Count-in', exact: true });
const steadyList = (page: Page) => page.getByRole('combobox', { name: 'Steady beat', exact: true });
const endsList = (page: Page) => page.getByRole('combobox', { name: 'The piece ends', exact: true });
async function openPiece(page: Page): Promise<void> {
    if ((await pieceMore(page).getAttribute('aria-expanded')) !== 'true') await pieceMore(page).click();
    await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
    for (const list of [countInList(page), steadyList(page), endsList(page)]) await expect(list).toBeVisible();
}
/**
 * Every part of the example but the bells set to repeat, and the bells chosen: once they repeat too, there is nothing to
 * say where the piece ends. It goes on ending where it did, and what is told of that says where it is set.
 */
async function everyOtherRepeats(page: Page): Promise<void> {
    for (const name of ['Drum', 'Fruit', 'Tune']) {
        await headOf(page, name).click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
    }
    await headOf(page, 'Bells').click();
}
const WHERE_IT_ENDS = 'You can change that in the piece\'s Settings, under "Ends".';
/** Type a number into a box of the inspector and press Enter. */
async function type(page: Page, name: string, value: string): Promise<void> {
    await field(page, name).fill(value);
    await field(page, name).press('Enter');
}
const step = async (page: Page, times: number) => { for (let i = 0; i < times; i++) await nextBeat(page).click(); };
/** How many steps Undo can take back, and Redo do again. */
const steps = (page: Page) => api<{ undo: number; redo: number }>(page, 'steps');
/** Type over all that a box holds, without leaving it. */
const retype = async (page: Page, text: string) => { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text); };
/** The mouse, or a finger, put down, moved while it is down, and let go of, each when it is asked: the page can be looked at in between. */
const hand = async (page: Page, by: 'the mouse' | 'a finger') => {
    if (by === 'the mouse') return { down: async (x: number, y: number) => { await page.mouse.move(x, y); await page.mouse.down(); }, to: (x: number, y: number) => page.mouse.move(x, y), up: () => page.mouse.up() };
    const touch = await page.context().newCDPSession(page);
    const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number }[]) => { await touch.send('Input.dispatchTouchEvent', { type, touchPoints }); };
    return { down: (x: number, y: number) => send('touchStart', { x, y }), to: (x: number, y: number) => send('touchMove', { x, y }), up: () => send('touchEnd') };
};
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
    test('three ways in, each a picture and a word, over where boards are made; a piece is not one board of each kind @smoke', async ({ page }) => {
        await open(page);
        await expect(page.getByRole('heading', { level: 1, name: 'Ensemble' })).toBeVisible();
        await expect(page.getByRole('heading', { level: 2, name: 'Start a piece' })).toBeVisible();
        // What a board becomes, and that a piece is not one of each kind: said before anything is pressed.
        await expect(page.locator('.ens-start-says')).toHaveText('A board for each group, up to 8: the same kind or different.');
        const ways = page.locator('.ens-start-do button');
        await expect(ways).toHaveText(['Add', 'Open', 'Example']);
        expect(await ways.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual(['Add a board', 'Open a saved piece', 'Example: see a song for several groups']);
        // The links to where boards are made come last, under words that say what they are: they are not what goes in
        // the lanes, and stood where they were read as that. The way back here is shown as it looks there: its logo.
        const makers = page.locator('.ens-makers a');
        await expect(makers).toHaveText(['Rhythm', 'Pitch', 'Notation']);
        expect(await makers.evaluateAll((all) => all.map((a) => a.getAttribute('aria-label')))).toEqual(['Rhythm: Create', 'Pitch: Create', 'Notation: Create']);
        for (const href of await makers.evaluateAll((all) => all.map((a) => a.getAttribute('href')))) expect(href).toMatch(/^\/resource-creator-[a-z]+\/$/);
        await expect(page.locator('.ens-makers-says')).toHaveText('No board yet? Make one, and press');
        await expect(page.locator('.ens-makers-says').getByRole('img', { name: 'Ensemble' })).toHaveAttribute('src', /ensemble/);
        const says = (await page.locator('.ens-makers-says').boundingBox())!;
        for (const way of await ways.all()) {
            const box = (await way.boundingBox())!;
            expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(80);
            expect(box.y + box.height).toBeLessThanOrEqual(says.y);
        }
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

/**
 * Pictures before words (the owner, 28 December 2026): every control of the page is a picture and at most one word, in
 * the look the app's other pages have.
 */
test.describe('Ensemble: pictures before words', () => {
    /** Every picture control on show, as it is drawn: its picture, its word, its whole name, and its place in the window. */
    const tilesNow = (page: Page) => page.evaluate(async () => {
        const all = [...document.querySelectorAll<HTMLElement>('.ens-tile')].filter((t) => t.checkVisibility({ visibilityProperty: true }));
        await Promise.all(all.map((t) => t.querySelector('img')?.decode().catch(() => undefined)));
        return all.map((t) => {
            const card = t.querySelector('.ens-card')!, pic = t.querySelector('.ens-pic')!, word = t.querySelector('.ens-word')!;
            const r = t.getBoundingClientRect(), p = pic.getBoundingClientRect(), w = word.getBoundingClientRect(), c = card.getBoundingClientRect();
            const img = pic instanceof HTMLImageElement ? pic : null;
            let ground: Element | null = t;
            while (ground && /rgba\(.*, 0\)|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
            return {
                word: word.textContent!.trim(), words: t.innerText.trim().replace(/\s+/g, ' '), name: (t.getAttribute('aria-label') ?? t.textContent!).trim().replace(/\s+/g, ' '), title: t.title, labelled: t.hasAttribute('aria-label'),
                control: t.tagName === 'BUTTON' || t.tagName === 'A', fixed: t.classList.contains('ens-fixed'), drawn: img ? img.complete && img.naturalWidth > 0 : pic.querySelectorAll('path, rect, circle').length > 0, quiet: img ? img.alt === '' : pic.getAttribute('aria-hidden') === 'true',
                picture: Math.min(p.width, p.height), width: r.width, height: r.height, left: r.left, right: r.right,
                inCard: p.left >= c.left - 0.5 && p.right <= c.right + 0.5 && p.top >= c.top - 0.5 && p.bottom <= c.bottom + 0.5,
                wordLeft: w.left, wordRight: w.right, wordTop: w.top,
                ink: getComputedStyle(word).color, ground: getComputedStyle(ground!).backgroundColor, off: t.getAttribute('aria-disabled') === 'true' || (t as HTMLButtonElement).disabled === true, raised: getComputedStyle(card).boxShadow !== 'none',
                on: t.getAttribute('aria-expanded') === 'true' || t.getAttribute('aria-pressed') === 'true', ring: /(rgba?\([^)]*\)) 0px 0px 0px 6px/.exec(getComputedStyle(card).boxShadow)?.[1] ?? null,
            };
        });
    });
    /**
     * Which picture each word stands with: a drawing the app has (its name in the Create pages' sprite), one of the owner's
     * files, one drawn for this page, which the app has not got, or none. A picture on the wrong word is worse than none.
     */
    const PICTURE_OF: Readonly<Record<string, string>> = {
        Menu: 'pi-out', Undo: 'pi-undo', Redo: 'pi-redo', Save: 'pi-save', Open: 'pi-load', New: 'this page\'s own', Add: 'pi-add', Example: 'pi-pm-lanes', Rhythm: 'rhythm.png', Pitch: 'pitch.png', Notation: 'notation.png',
        Play: 'pi-play', Pause: 'pi-pause', Rewind: 'pi-rewind', Back: 'pi-prev', Next: 'pi-next', Export: 'pi-film', All: 'everyone.png', Smaller: 'pi-zoom-out', Fit: 'this page\'s own', Larger: 'pi-zoom-in',
        Tempo: 'tempo.png', Beats: 'beats.png', Settings: 'settings.png', 'Count-in': 'pi-count-in', 'Steady beat': 'pi-steady', Ends: 'pi-flag-end',
        // (Edit has the picture of the page it goes to: the one its own name says, below.)
        Edit: '', More: 'this page\'s own', Up: 'pi-up', Down: 'pi-down', Copy: 'this page\'s own', Remove: 'pi-bin', Close: 'pi-clear',
        'Comes in': 'pi-flag', Repeat: 'repeat.png', Listen: 'everyone.png', 'How loud': 'pi-speaker', 'Shown as': 'this page\'s own', Name: 'none', Sound: 'none', Key: 'none',
    };
    /** The pictures there are, by what is in them: each drawing of the sprite, as a page writes it out again, and each of the owner's files, by its bytes. */
    async function picturesByWhatIsInThem(page: Page): Promise<Map<string, string>> {
        const sprite = [...(await readFile('resource-creator/index.html', 'utf8')).matchAll(/<symbol\b[^>]*\bid="(pi-[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2].trim()] as const);
        const drawn = await page.evaluate((all) => all.map(([id, inside]) => { const t = document.createElement('template'); t.innerHTML = `<svg>${inside}</svg>`; return [t.content.firstElementChild!.innerHTML, id] as const; }), sprite);
        const files = await Promise.all([...['rhythm', 'pitch', 'notation', 'ensemble'].map((n) => `src/hub/icons/${n}.png`), ...['everyone', 'tempo', 'beats', 'settings', 'repeat'].map((n) => `src/ensemble/pictures/${n}.png`)].map(async (at) => [(await readFile(at)).toString('base64'), at.slice(at.lastIndexOf('/') + 1)] as const));
        return new Map([...drawn, ...files]);
    }
    /** What is in a picture, as the map above has it: an image's bytes, whether it was put into the page as it was built or is a file. */
    async function insideOf(page: Page, picture: string): Promise<string> {
        if (picture === '' || picture.startsWith('<')) return picture;
        return picture.startsWith('data:') ? picture.slice(picture.indexOf(',') + 1) : (await (await page.request.get(picture)).body()).toString('base64');
    }
    /** Every word on show that has a picture, or could have one, with what is in it: a tile's, and the name's of a list or a box. */
    const wordsNow = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.ens-tile, .ens-field')].filter((t) => t.checkVisibility({ visibilityProperty: true })).map((t) => {
        const pic = t.querySelector('.ens-pic');
        return { word: t.querySelector('.ens-word')!.textContent!.trim(), name: t.getAttribute('aria-label') ?? '', picture: pic instanceof HTMLImageElement ? pic.src : pic?.innerHTML ?? '' };
    }));
    /** Every one of them is the picture its word has everywhere; and one drawn for this page is no other's. */
    async function expectRightPictures(page: Page, where: string): Promise<void> {
        const known = await picturesByWhatIsInThem(page), own = new Map<string, string>();
        for (const { word, name, picture } of await wordsNow(page)) {
            const inside = await insideOf(page, picture);
            const is = inside === '' ? 'none' : known.get(inside) ?? 'this page\'s own';
            expect(is, `${where}: the picture of "${word}"`).toBe(word === 'Edit' ? `${/ in (Rhythm|Pitch|Notation)$/.exec(name)?.[1].toLowerCase()}.png` : PICTURE_OF[word]);
            if (is !== 'this page\'s own') continue;
            expect(own.get(inside) ?? word, `${where}: "${word}" has a picture of its own`).toBe(word);
            own.set(inside, word);
        }
    }
    /**
     * Every control on show that is neither a tile nor a named list or box, by what it is. There are six, and any other is
     * its tag and its words: a lane's head (its part's picture and name), the box of the piece's name, the box of its
     * tempo beside the metronome, a part's handle; and, beside what is said of two keys, what may be tried, which is said in
     * a whole sentence, and the part to edit instead (the picture of the page it was made on, and its name).
     */
    const otherControls = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a[href], select, input, textarea, summary, [role="button"], [role="menuitem"], [role="slider"]')]
        .filter((c) => c.checkVisibility({ visibilityProperty: true }) && c.getBoundingClientRect().width > 2 && !c.closest('.ens-tile, .ens-field'))
        .map((c) => c.matches('.ens-head-pick') && c.querySelector('img, svg') ? 'a lane\'s head' : c.matches('input.ens-title') ? 'the piece\'s name' : c.matches('.ens-set:has(img, svg) input') ? 'its tempo'
            : c.matches('.ens-handle') ? 'a part\'s handle' : c.matches('.ens-notes .ens-try') ? 'what may be tried' : c.matches('.ens-notes .ens-adapt') && c.querySelector('img') ? 'a part to edit' : `${c.tagName.toLowerCase()} "${c.innerText.trim()}"`));
    const OTHERS = ['a lane\'s head', 'the piece\'s name', 'its tempo', 'a part\'s handle', 'what may be tried', 'a part to edit'];
    /** What holds of every one of them, whatever is open: held at each step of the test below. */
    async function expectPictures(page: Page, where: string, least: number): Promise<Awaited<ReturnType<typeof tilesNow>>> {
        await expectRightPictures(page, where);
        expect((await otherControls(page)).filter((c) => !OTHERS.includes(c)), `${where}: controls that are no picture and word`).toEqual([]);
        const all = await tilesNow(page);
        expect(all.length, `${where}: how many`).toBeGreaterThanOrEqual(least);
        const width = page.viewportSize()!.width;
        for (const t of all) {
            const at = `${where}: "${t.word}"`;
            expect(t.drawn, `${at} has its picture`).toBe(true);
            expect(t.quiet, `${at}: the picture is not read out`).toBe(true);
            expect(t.picture, `${at}: the picture is large enough to know`).toBeGreaterThanOrEqual(32);
            expect(t.inCard, `${at}: the picture is inside its card`).toBe(true);
            expect(t.word, `${at}: one word`).toMatch(/^\S+$/);
            // And no other words on it, but how many beats there are where that is not to be chosen.
            expect(t.fixed ? t.words.replace(/ \d+$/, '') : t.words, `${at}: nothing else on it to read`).toBe(t.word);
            // What is seen is said in the whole name too, so a teacher who says the word reaches the button; and a name
            // that is more than the word is under the pointer.
            expect(t.name.toLowerCase(), `${at}: the word is in its name, "${t.name}"`).toContain(t.word.toLowerCase());
            if (t.labelled) expect(t.title, `${at}: its whole name under the pointer`).toBe(t.name);
            if (t.control) expect(Math.min(t.width, t.height), `${at}: a full touch target`).toBeGreaterThanOrEqual(44);
            // In the window, whole.
            for (const x of [t.left, t.wordLeft]) expect(x, `${at}: in the window`).toBeGreaterThanOrEqual(0);
            for (const x of [t.right, t.wordRight]) expect(x, `${at}: in the window`).toBeLessThanOrEqual(width);
            // What is open, or on, is ringed, in a colour that can be told from what is behind it; and nothing else is.
            expect(t.ring !== null, `${at}: ${t.on ? 'open or on, so ringed' : 'neither open nor on, so no ring'}`).toBe(t.on);
            if (t.ring !== null) expect(contrastRatio(parseColour(t.ring), parseColour(t.ground)), `${at}: its ring can be seen`).toBeGreaterThanOrEqual(3);
            // (One that is off is paler, which is how it looks off.)
            if (!t.off) expect(contrastRatio(parseColour(t.ink), parseColour(t.ground)), `${at}: its word can be read`).toBeGreaterThanOrEqual(4.5);
        }
        expect(await page.locator('.ens-word').evaluateAll((all) => all.filter((w) => w.checkVisibility() && !/^[A-Z]/.test(w.textContent!.trim())).map((w) => w.textContent)), `${where}: words that begin small`).toEqual([]);
        // A group with a line before it has something in it.
        expect(await page.locator('.ens-group').evaluateAll((all) => all.filter((g) => (g as HTMLElement).checkVisibility() && ![...g.children].some((c) => (c as HTMLElement).checkVisibility())).length), `${where}: empty groups`).toBe(0);
        // No word runs into the next on its line.
        const byLine = [...all].sort((a, b) => Math.round(a.wordTop) - Math.round(b.wordTop) || a.wordLeft - b.wordLeft);
        for (let i = 1; i < byLine.length; i++) {
            if (Math.abs(byLine[i].wordTop - byLine[i - 1].wordTop) > 2) continue;
            expect(byLine[i].wordLeft - byLine[i - 1].wordRight, `${where}: "${byLine[i - 1].word}" and "${byLine[i].word}"`).toBeGreaterThanOrEqual(2);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${where}: nothing past the side`).toBeLessThanOrEqual(0);
        return all;
    }

    for (const [width, height] of [[1280, 800], [1024, 768], [390, 844], [360, 740], [320, 640]] as const) {
        test(`every control is a picture and one word, whole in the window and large enough to press, whatever is open (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            expect((await expectPictures(page, 'the first screen', 7)).map((t) => t.word)).toEqual(['Menu', 'Add', 'Open', 'Example', 'Rhythm', 'Pitch', 'Notation']);
            await example(page);
            const names_ = (await expectPictures(page, 'a piece', 18)).map((t) => t.word);
            // In the order of the work, on every window: the piece and its file; playing it; how much is in view; how it goes.
            expect(names_.filter((w) => w !== 'Menu')).toEqual(['Undo', 'Redo', 'Save', 'Open', 'New', 'Add', 'Play', 'Rewind', 'Back', 'Next', 'Export', 'Smaller', 'Fit', 'Larger', 'Tempo', 'Beats', 'Settings']);
            await openPiece(page);
            expect((await expectPictures(page, 'the piece\'s settings open', 18)).filter((t) => t.on).map((t) => t.word), 'what is open or on').toEqual(['Fit', 'Settings']);
            await headOf(page, 'Bells').click();
            await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
            const open_ = (await expectPictures(page, 'a part\'s settings and its menu', 25)).map((t) => t.word);
            expect(open_.slice(-8)).toEqual(['Edit', 'Settings', 'More', 'Up', 'Down', 'Copy', 'Remove', 'Close']);
            await page.keyboard.press('Escape');
            await openMore(page);
            await field(page, 'Listen to').selectOption({ label: 'This part alone' });
            expect((await expectPictures(page, 'one part heard', 19)).map((t) => t.word)).toContain('All');
            // Taken back to nothing, with only Redo to press on the bar: what is for a piece goes, and its lines with it.
            await page.getByRole('button', { name: 'Undo' }).click();
            await expect(page.getByRole('heading', { level: 2, name: 'Start a piece' })).toBeVisible();
            expect((await expectPictures(page, 'taken back to nothing', 9)).map((t) => t.word)).toEqual(['Menu', 'Undo', 'Redo', 'Add', 'Open', 'Example', 'Rhythm', 'Pitch', 'Notation']);
        });
    }

    test('what is heard, where that is not every part, is a picture and the part\'s name: all of it is read out and under the pointer, and on a computer the lanes stay where they are as it comes', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 800 });
        await open(page);
        await example(page);
        await headOf(page, 'Drum').click();
        const plate = page.locator('.ens-hearing'), listenTo = field(page, 'Listen to');
        /** The words on it that can be seen. */
        const seen = () => plate.evaluate((el) => [...el.querySelectorAll('b, .ens-word')].map((e) => e.textContent).concat([...el.querySelectorAll('.ens-hearing-what > span')].filter((e) => !e.classList.contains('ens-visually-hidden')).map((e) => e.textContent)));
        const drawing = (target: Locator) => target.evaluate((svg) => svg.innerHTML);
        const lanesTop = async () => (await page.locator('.ens-timeline').boundingBox())!.y;
        const heardAs = {
            'This part alone': { says: (name: string) => `Hearing "${name}" alone.`, picture: inspector(page).locator('.ens-field', { has: page.getByRole('combobox', { name: 'How loud', exact: true }) }).locator('svg') },
            'The other parts': { says: (name: string) => `Hearing the others, without "${name}".`, picture: page.locator('.ens-head-tag svg').first() },
        } as const;
        const long = 'Violins and cellos of the strings';
        for (const name of ['Drum', long]) {
            if (name === long) {
                await openMore(page);
                await field(page, 'Name').fill(long);
                await field(page, 'Name').press('Tab');
            }
            for (const width of [1440, 1366, 1280]) {
                await page.setViewportSize({ width, height: 800 });
                await listenTo.selectOption({ label: 'All the parts' });
                await expect(plate).toBeHidden();
                const top = await lanesTop();
                for (const choice of ['This part alone', 'The other parts'] as const) {
                    await listenTo.selectOption({ label: choice });
                    await expect(plate).toContainText(heardAs[choice].says(name));
                    await expect(plate).toHaveAttribute('title', heardAs[choice].says(name));
                    expect(await seen(), `${choice}, ${width} wide: what is seen`).toEqual([name, 'All']);
                    expect(await drawing(plate.locator('.ens-hearing-what svg')), `${choice}: its picture`).toBe(await drawing(heardAs[choice].picture));
                    expect(await lanesTop(), `${choice}, ${width} wide: the lanes stay where they are`).toBe(top);
                }
            }
        }
    });

    test('the first line of a small phone is the way back, the logo and the piece\'s name; the second its six tools; and the lanes start under it', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await open(page);
        await example(page);
        const top = async (target: Locator) => Math.round((await target.boundingBox())!.y);
        const name = page.getByLabel('Name of the piece');
        expect(await top(name)).toBe(await top(page.getByRole('link', { name: 'Back to the start menu' }).locator('.ens-card')));
        expect((await name.boundingBox())!.width, 'the name can be read').toBeGreaterThanOrEqual(150);
        const tools = await Promise.all(['Undo', 'Redo', 'Save the piece as a file', 'Open a saved piece', 'New piece: this one is put away', 'Add a board'].map((n) => top(page.getByRole('button', { name: n, exact: true }))));
        expect(new Set(tools).size, `six tools on one line: ${tools.join(', ')}`).toBe(1);
        expect(await top(page.locator('.ens-timeline')), 'the lanes are in the top third of the window').toBeLessThanOrEqual(200);
    });

    for (const width of [1440, 1024, 390]) {
        test(`with a piece open the logo is beside the way back and the piece's name beside the logo; with none, the logo and the page's name are in the middle (${width} wide)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await open(page);
            const across = async (target: Locator) => { const b = (await target.boundingBox())!; return { left: b.x, right: b.x + b.width }; };
            const back = page.getByRole('link', { name: 'Back to the start menu' }), logo = page.locator('.ens-bar img.ens-logo');
            const pair = { left: (await across(logo)).left, right: (await across(page.getByRole('heading', { level: 1, name: 'Ensemble' }))).right }, way = await across(back);
            // In the middle of what the way back leaves.
            expect(Math.abs((pair.left - way.right) - (width - pair.right)), 'as much room on either side').toBeLessThanOrEqual(24);
            await example(page);
            const [from, at, name] = await Promise.all([across(back), across(logo), across(page.getByLabel('Name of the piece'))]);
            expect(at.left - from.right, 'the logo beside the way back').toBeLessThanOrEqual(16);
            expect(name.left - at.right, 'the name beside the logo').toBeLessThanOrEqual(16);
            expect(at.left - from.right).toBeGreaterThanOrEqual(8);
        });
    }

    for (const [width, height] of [[1280, 800], [390, 844], [320, 640]] as const) {
        test(`a lane's head has its picture, its name and its two small marks in it, none over another, whatever the part is called (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            await headOf(page, 'Drum').click();
            await openMore(page);
            await field(page, 'How loud').selectOption({ label: 'Silent' });
            const head = page.locator('.ens-head').first();
            for (const called of ['Drum', 'Hand drum', 'Glockenspiel and chime bars, second group']) {
                await field(page, 'Name').fill(called);
                await field(page, 'Name').press('Enter');
                await expect(head.locator('.ens-head-name')).toHaveText(called);
                const boxes = await head.evaluate((h) => Object.fromEntries((['pick', 'icon', 'name', 'repeats', 'tag'] as const).map((n) => { const b = h.querySelector(`.ens-head-${n}`)!.getBoundingClientRect(); return [n, { left: b.left, top: b.top, right: b.right, bottom: b.bottom }]; })));
                const { pick, ...inside } = boxes;
                for (const [n, b] of Object.entries(inside)) {
                    expect(b.left >= pick.left && b.right <= pick.right && b.top >= pick.top && b.bottom <= pick.bottom, `"${called}": its ${n} is in the head: ${JSON.stringify({ b, pick })}`).toBe(true);
                    for (const [m, c] of Object.entries(inside)) if (m > n) expect(b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom, `"${called}": its ${n} over its ${m}`).toBe(false);
                }
                // The marks go with the name, straight under it.
                expect(Math.abs(inside.repeats.left - inside.name.left), `"${called}": the marks begin where the name does`).toBeLessThanOrEqual(1);
                expect(inside.repeats.top - inside.name.bottom, `"${called}": and are under it`).toBeLessThanOrEqual(6);
            }
        });
    }

    test('on a phone each name that a part begins with is read whole in its lane\'s head: no word of it is broken over two lines', async ({ page }) => {
        await open(page);
        await bring(page, cardBoard('My Rhythm board.json', 'syllables', [['ta'], ['ta-di']], { title: 'My Rhythm board' }));
        await headOf(page, 'Rhythm').click();
        await openMore(page);
        const name = page.locator('.ens-head-name').first();
        for (const called of ['Rhythm', 'Fruit', 'Bells', 'Hand signs', 'Stave cards', 'Note cards', 'Tune']) {
            await field(page, 'Name').fill(called);
            await field(page, 'Name').press('Enter');
            await expect(name).toHaveText(called);
            for (const [width, height] of [[320, 640], [390, 844], [700, 900]] as const) {
                await page.setViewportSize({ width, height });
                const lines = await name.evaluate((n) => {
                    let at = 0;
                    return n.textContent!.split(' ').map((word) => {
                        const of = document.createRange();
                        of.setStart(n.firstChild!, at);
                        of.setEnd(n.firstChild!, at + word.length);
                        at += word.length + 1;
                        return new Set([...of.getClientRects()].map((r) => Math.round(r.top))).size;
                    });
                });
                expect(lines, `"${called}" at ${width} px: how many lines each word is on`).toEqual(called.split(' ').map(() => 1));
            }
        }
    });

    test('the owner\'s own pictures are on what they were drawn for: Ensemble, everyone, the tempo, the beats, the settings, and repeating', async ({ page }) => {
        await open(page);
        // Which of the owner's files an image is, by its bytes: a small one is put into the page itself when it is built,
        // so its address says nothing.
        const files = new Map(await Promise.all(['src/hub/icons/ensemble.png', ...['everyone', 'tempo', 'beats', 'settings', 'repeat'].map((n) => `src/ensemble/pictures/${n}.png`)].map(async (at) => [(await readFile(at)).toString('base64'), /(\w+)\.png$/.exec(at)![1]] as const)));
        const file = async (target: Locator) => {
            const src = (await target.evaluate((img) => (img as HTMLImageElement).src));
            const bytes = src.startsWith('data:') ? src.slice(src.indexOf(',') + 1) : (await (await page.request.get(src)).body()).toString('base64');
            return files.get(bytes) ?? `none of the owner's: ${src.slice(0, 80)}`;
        };
        const repeating = async () => Promise.all((await page.locator('.ens-head').all()).map(async (h) => Promise.all((await h.locator('.ens-head-repeats img').all()).map(file))));
        // The page's own logo is beside its name, and in the line that says what to press on a Create page.
        expect(await file(page.locator('.ens-bar img.ens-logo'))).toBe('ensemble');
        expect(await file(page.locator('.ens-makers-says img'))).toBe('ensemble');
        await example(page);
        await expect(page.locator('.ens-bar img.ens-logo')).toBeVisible();
        expect(await file(page.locator('.ens-tempo img'))).toBe('tempo');
        expect(await file(page.locator('.ens-metre img'))).toBe('beats');
        expect(await file(pieceMore(page).locator('img'))).toBe('settings');
        // Repeating: under the name of the one part that repeats, and beside the setting that says so.
        expect(await repeating()).toEqual([['repeat'], [], [], []]);
        await headOf(page, 'Bells').click();
        const pictureOf = (name: string) => inspector(page).locator('.ens-field', { has: page.getByRole('combobox', { name, exact: true }) }).locator('img');
        expect(await file(pictureOf('Repeat: when its music ends'))).toBe('repeat');
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        expect(await repeating()).toEqual([['repeat'], [], ['repeat'], []]);
        await expect(headOf(page, 'Bells')).toHaveAccessibleName('Bells: Bells, 4 beats. Repeats. Settings');
        await openMore(page);
        expect(await file(pictureOf('Listen to'))).toBe('everyone');
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        expect(await file(page.locator('.ens-hearing img'))).toBe('everyone');
        // In a piece of cards the beats in a bar are a list to choose from, under the same picture.
        await page.evaluate((keys) => { for (const key of keys) localStorage.removeItem(key); }, [KEPT, ASIDE]);
        await open(page);
        await bring(page, cardBoard('drum.json', 'syllables', [['ta'], ['ta-di']]));
        await expect(page.getByRole('combobox', { name: 'Beats in a bar', exact: true })).toBeVisible();
        expect(await file(page.locator('.ens-metre img'))).toBe('beats');
    });

    test('a picture that is raised is a button that does something; one that only names the box beside it is flat, joined to it, and pressed it goes to the box; and beats that are a part\'s own are flat too, and say whose they are when they are pressed', async ({ page }) => {
        await open(page);
        await example(page);
        const all = await tilesNow(page);
        expect(all.filter((t) => t.raised).map((t) => t.word)).toEqual(all.filter((t) => t.control && !t.fixed).map((t) => t.word));
        expect(all.filter((t) => !t.raised).map((t) => t.word)).toEqual(['Tempo', 'Beats']);
        const card = (await page.locator('.ens-tempo .ens-card').boundingBox())!, box = (await page.getByLabel('Tempo').boundingBox())!;
        expect(Math.abs(card.x + card.width - box.x), 'joined').toBeLessThanOrEqual(1);
        expect([box.y, box.height]).toEqual([card.y, card.height]);
        await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
        await expect(page.getByLabel('Tempo')).toBeFocused();
        // The beats a part's own music gives the piece are not to be chosen: a number. Why is under the pointer, and for a
        // finger or a key, which have none, a press tells it in sight and changes nothing.
        const beats = barsOf(page, 'Tune');
        await expect(beats).toHaveText('Beats4');
        await expect(beats).toHaveAttribute('title', '4 beats in a bar, as "Tune" is written');
        await expect(page.locator('.ens-metre').locator('input, select')).toHaveCount(0);
        const before = await piece(page);
        for (const press of [() => beats.click(), async () => { await beats.focus(); await page.keyboard.press('Enter'); }]) {
            await press();
            await expect(told(page)).toHaveText('4 beats in a bar, as "Tune" is written.');
            await expect(told(page)).toBeInViewport({ ratio: 1 });
            await expect(said(page)).toHaveText('4 beats in a bar, as "Tune" is written.');
            await expect(beats).toBeFocused();
        }
        expect(await piece(page)).toEqual(before);
        expect(await steps(page)).toEqual({ undo: 1, redo: 0 });
    });

    test('Play\'s picture and word change as it does, and a press that began on one of them is not lost', async ({ page }) => {
        await open(page);
        await example(page);
        const drawing_ = () => playButton(page).locator('.ens-pic').innerHTML();
        const ready = await drawing_();
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await expect(playButton(page)).toHaveAccessibleName('Pause');
        expect(await drawing_()).not.toBe(ready);
        // It is changed when that changes, and not on every beat: what is under a teacher's finger stays what it was.
        await page.locator('.ens-play .ens-pic').evaluate((pic) => pic.setAttribute('data-kept', ''));
        await expect(beatLabel(page)).toHaveText('Count-in: 3 of 4');
        await expect(page.locator('.ens-play .ens-pic[data-kept]')).toHaveCount(1);
        // Down on the button, its picture changed while the finger is on it, up again: the press is the button's.
        const box = (await playButton(page).boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + 20);
        await page.mouse.down();
        await page.evaluate(() => { const pic = document.querySelector('.ens-play .ens-card')!; pic.replaceChildren(pic.firstElementChild!.cloneNode(true)); });
        await page.mouse.up();
        await expect(playButton(page)).toHaveText('Play');
        expect(await drawing_()).toBe(ready);
    });

    test('in the system\'s own colours the pictures keep their cards, and what is open or on has an outline, since no shadow is drawn there', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await open(page);
        await example(page);
        const cardOf = (button: Locator) => button.locator('.ens-card').evaluate((c) => { const s = getComputedStyle(c); return { ground: s.backgroundColor, outline: s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) }; });
        const fit = page.getByRole('button', { name: 'Fit the whole piece in the window' });
        expect(await cardOf(fit), 'on').toEqual({ ground: 'rgb(199, 195, 255)', outline: 4 });
        expect(await cardOf(pieceMore(page)), 'shut').toEqual({ ground: 'rgb(199, 195, 255)', outline: 0 });
        await pieceMore(page).click();
        await page.mouse.move(0, 0);
        expect((await cardOf(pieceMore(page))).outline, 'open').toBe(4);
        expect((await cardOf(playButton(page))).ground).toBe('rgb(255, 228, 92)');
    });

    test('a list or a box is named in a word or two; its whole name is under the pointer, over the word as over the control; and a reader is given each control\'s name whole, and once', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await example(page);
        await openPiece(page);
        await headOf(page, 'Drum').click();
        await openMore(page);
        /** What the pointer is told, resting on the middle of something. */
        const pointed = (target: Locator) => target.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest<HTMLElement>('[title]')?.title ?? ''; });
        const list = (name: string) => page.getByRole('combobox', { name, exact: true });
        const wordOf = (control: Locator) => control.evaluate((c: HTMLSelectElement) => c.closest('.ens-field, .ens-set')!.querySelector('label .ens-word')!.textContent!.trim());
        for (const [name, word] of [['The piece ends', 'Ends'], ['Repeat: when its music ends', 'Repeat'], ['Listen to', 'Listen'], ['Count-in', 'Count-in'], ['Steady beat', 'Steady beat'], ['How loud', 'How loud'], ['Shown as', 'Shown as'], ['Sound', 'Sound']] as const) {
            expect(await wordOf(list(name)), name).toBe(word);
            const label = page.locator(`label[for="${await list(name).getAttribute('id')}"]`);
            for (const target of [label, list(name)]) expect(await pointed(target), `${name}, under the pointer`).toBe(name === word ? '' : name);
        }
        // The second list of the two under Repeat has no word of its own: its name is on it.
        await expect(list('How many times'), 'the second list under Repeat, by its name').toBeVisible();
        expect(await pointed(list('How many times'))).toBe('How many times');
        // Everything there is to press, choose from or type in, as a screen reader is given it, in the page's own order.
        const cdp = await page.context().newCDPSession(page);
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        const controls = nodes.filter((n) => !n.ignored && ['button', 'link', 'combobox', 'textbox', 'spinbutton', 'menuitem'].includes(n.role?.value)).map((n) => ({ name: n.name?.value as string, also: (n.description?.value ?? '') as string }));
        expect(controls.filter((c) => c.also !== '').map((c) => `${c.name} | ${c.also}`), 'anything read after a name').toEqual([]);
        expect(controls.map((c) => c.name).sort()).toEqual([
            '4 beats in a bar, as "Tune" is written', 'Add a board', 'Back a beat', 'Back to the start menu', 'Bells: Bells, 4 beats. Settings', 'Close the settings of Drum', 'Count-in', 'Drum: Rhythm, 4 beats. Sound: Hand drum. Repeats. Settings',
            'Edit "Drum" in Rhythm', 'Edit "Tune" in Notation', 'Export: videos and PDFs to save', 'Fit the whole piece in the window', 'Fruit: Fruit characters, 4 beats. Settings', 'How loud', 'How many times', 'Larger: less of the piece in the window', 'Listen to', 'More: move, copy or remove', 'Name', 'Name of the piece',
            'New piece: this one is put away', 'Next beat', 'Open a saved piece', 'Play', 'Redo', 'Repeat: when its music ends', 'Rewind to the start: before the first beat', 'Save the piece as a file', 'Settings: count-in, steady beat, ending',
            'Settings: name, look and sound', 'Shown as', 'Smaller: more of the piece in the window', 'Sound', 'Steady beat', 'Tempo', 'The piece ends', 'Try "Bells" in G', 'Tune: Tune on the stave, 8 beats. Settings', 'Undo', 'bar', 'beat',
        ].sort());
        await expect(page.getByRole('group', { name: 'Comes in on', exact: true }).getByRole('spinbutton')).toHaveCount(2);
    });

    test('in a piece with no bars a part comes in on a beat, and the word stands beside its one box', async ({ page }) => {
        await open(page);
        await bring(page, cardBoard('drum.json', 'syllables', [['ta'], ['ta-di']]), cardBoard('bells.json', 'syllables', [['ta']]));
        await expect(heads(page)).toHaveCount(2);
        await headOf(page, 'bells').click();
        const box = field(page, 'Comes in on beat'), place = inspector(page).locator('.ens-field', { has: page.getByRole('spinbutton', { name: 'Comes in on beat', exact: true }) });
        await expect(place.locator('label .ens-word')).toHaveText('Comes in');
        // Seen: "Comes in", its picture, "beat" and the box. A reader has the name whole, and not the word twice.
        const word = place.locator('.ens-entry-boxes > span');
        await expect(word).toHaveText('beat');
        await expect(word).toBeVisible();
        await expect(word).toHaveAttribute('aria-hidden', 'true');
        const [said_, typed] = [(await word.boundingBox())!, (await box.boundingBox())!];
        expect(typed.x - (said_.x + said_.width), 'beside the box').toBeLessThanOrEqual(8);
        expect(Math.abs((said_.y + said_.height / 2) - (typed.y + typed.height / 2)), 'on its line').toBeLessThanOrEqual(2);
    });

    for (const [width, height] of [[1280, 800], [1024, 768], [820, 1180], [390, 844], [320, 640]] as const) {
        test(`how a part repeats and how many times are one choice to look at: two lists under one picture and one word (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            await headOf(page, 'Drum').click();
            const when = field(page, 'Repeat: when its music ends'), times = field(page, 'How many times'), place = inspector(page).locator('.ens-repeats');
            await expect(place.getByRole('combobox')).toHaveCount(2);
            await expect(place.locator('.ens-pic')).toHaveCount(1);
            await expect(place.locator('.ens-word')).toHaveText(['Repeat']);
            // Beside each other where there is room for both, or one under the other: each inside the settings, and whole.
            const [a, b, all] = [(await when.boundingBox())!, (await times.boundingBox())!, (await inspector(page).boundingBox())!];
            if (width > 700) expect(b.y, 'on one line').toBe(a.y);
            for (const list of [a, b]) {
                expect(list.x).toBeGreaterThanOrEqual(all.x);
                expect(list.x + list.width).toBeLessThanOrEqual(all.x + all.width);
            }
            expect(b.y >= a.y + a.height || b.x >= a.x + a.width, 'neither over the other').toBe(true);
            for (const list of [when, times]) {
                const words = await list.evaluate((select: HTMLSelectElement) => {
                    const style = getComputedStyle(select), measure = document.createElement('canvas').getContext('2d')!;
                    measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                    return select.clientWidth - parseFloat(style.paddingLeft) - Math.max(parseFloat(style.paddingRight), 28) - measure.measureText(select.selectedOptions[0].textContent!).width;
                });
                expect(words, 'what is chosen can be read whole').toBeGreaterThanOrEqual(0);
            }
            // A part that does not repeat has the one list, and no place kept for the other.
            await when.selectOption({ label: 'Play once, then show rests' });
            await expect(inspector(page).locator('.ens-both').getByRole('combobox')).toHaveCount(1);
        });
    }

    test('the pointer over a picture that is a button lights its card; over one that only names the box beside it, it does not', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await example(page);
        const cardOf = (tile: Locator) => tile.locator('.ens-card'), ground = (card: Locator) => card.evaluate((c) => getComputedStyle(c).backgroundColor);
        for (const [tile, lights] of [[page.getByRole('button', { name: 'Undo' }), true], [playButton(page), true], [page.locator('.ens-tempo .ens-tile'), false]] as const) {
            await page.mouse.move(2, 400);
            const before = await ground(cardOf(tile));
            await tile.hover();
            if (lights) await expect.poll(() => ground(cardOf(tile))).not.toBe(before);
            else { await page.waitForTimeout(250); expect(await ground(cardOf(tile)), 'the tempo\'s').toBe(before); }
        }
    });

    test('what is said of the piece is true of it: no count-in is spoken of where there is none, one beat is one beat, and a silent part is not among those heard', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await open(page);
        // One rhythm of one beat.
        await bring(page, cardBoard('one.json', 'syllables', [['ta']]));
        await expect(heads(page)).toHaveCount(1);
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await steadyList(page).selectOption({ label: 'On' });
        await steadyList(page).selectOption({ label: 'Off' });
        await expect(said(page)).toHaveText('The steady beat is off.');
        await endsList(page).selectOption({ label: 'After beat 2' });
        await expect(said(page)).toHaveText('The piece is 2 beats long.');
        await endsList(page).selectOption({ label: 'When its parts have finished' });
        await expect(said(page)).toHaveText('The piece ends when its parts have finished: it is 1 beat long.');
        // With a count-in, it goes on being heard, and that is said.
        await countInList(page).selectOption({ index: 1 });
        await steadyList(page).selectOption({ label: 'On' });
        await steadyList(page).selectOption({ label: 'Off' });
        await expect(said(page)).toHaveText('The steady beat is off. The count-in is still heard.');
        // A longer piece on a phone, as large as it goes: how much of it is in the window.
        await bring(page, cardBoard('long.json', 'syllables', Array.from({ length: 16 }, () => ['ta'] as const)));
        await expect(heads(page)).toHaveCount(2);
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        const heard = new Set<string>();
        for (let i = 0; i < 12 && await larger.isEnabled(); i++) { await larger.click(); heard.add((await said(page).textContent())!.trim()); }
        for (const words of heard) expect(words).toMatch(/^About (1 of the piece's 16 beats is|(?:[2-9]|1\d) of the piece's 16 beats are) in the window\.$/);
        expect([...heard].at(-1)).toMatch(/^About [1-3] of /);
        // Every part heard, but the one that is silent in the piece.
        await headOf(page, 'one').click();
        await field(page, 'How loud').selectOption({ label: 'Silent' });
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await page.getByRole('button', { name: 'All: hear all the parts' }).click();
        await expect(said(page)).toHaveText('Hearing all the parts but "one", which is silent.');
        await field(page, 'How loud').selectOption({ label: 'Medium' });
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await page.getByRole('button', { name: 'All: hear all the parts' }).click();
        await expect(said(page)).toHaveText('Hearing all the parts.');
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
        // How each is shown: one crotchet for a rhythm on a line, Notation's picture for the stave, or a card of the cards it
        // is shown with. The drum and the fruit are both Rhythm's, and are told apart.
        expect(await headPictures(page)).toEqual(['ta.jpg', 'notation.png', 'do.jpg', 'beet.jpg']);
        // A card is shown whole, with a card's corners; a section's picture is cut to a circle, as the lanes' own labels cut it.
        expect(await page.locator('.ens-head-icon').evaluateAll((all) => all.map((i) => getComputedStyle(i).clipPath === 'none'))).toEqual([true, false, true, true]);
        expect(await page.locator('.ens-head-pick').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual([
            'Drum: Rhythm, 4 beats. Sound: Hand drum. Repeats. Settings', 'Tune: Tune on the stave, 8 beats. Settings', 'Bells: Bells, 4 beats. Settings', 'Fruit: Fruit characters, 4 beats. Settings',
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
        await expect(barsOf(page, 'Tune')).toHaveText('Beats4');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        // How it is played: Play, and no more than that. What is set once for a piece is put away until it is asked for.
        await expect(playButton(page)).toHaveText('Play');
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(pieceMore(page)).toHaveAttribute('aria-controls', 'ens-piece-settings');
        for (const list of [countInList(page), steadyList(page), endsList(page)]) await expect(list).toBeHidden();
        // Asked for: counted in for a bar, with the steady beat under it, to the end of its parts. That it is open is
        // said, and the focus stays on the button that opened it.
        await pieceMore(page).click();
        await expect(said(page)).toHaveText('The count-in, the steady beat and where the piece ends are open.');
        await expect(pieceMore(page)).toBeFocused();
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
        for (const list of [countInList(page), steadyList(page), endsList(page)]) await expect(list).toBeVisible();
        await expect(countInList(page).locator('option')).toHaveText(['None', '1 bar', '2 bars']);
        await expect(countInList(page).locator('option:checked')).toHaveText('1 bar');
        await expect(steadyList(page).locator('option:checked')).toHaveText('On');
        await expect(endsList(page).locator('option:checked')).toHaveText('When its parts have finished');
        // They are a line of their own straight under the line their button is in, and over the lanes.
        const lineOf = async (target: Locator) => { const box = (await target.boundingBox())!; return { top: box.y, foot: box.y + box.height }; };
        const playLine = await lineOf(playButton(page)), opened = await lineOf(countInList(page));
        expect(opened.top).toBeGreaterThanOrEqual(playLine.foot);
        expect(opened.foot).toBeLessThanOrEqual((await lineOf(page.locator('.ens-timeline'))).top);
        for (const list of [steadyList(page), endsList(page)]) expect((await lineOf(list)).top).toBe(opened.top);
        // Put away again, and said.
        await pieceMore(page).click();
        await expect(said(page)).toHaveText('The count-in, the steady beat and where the piece ends are put away.');
        for (const list of [countInList(page), steadyList(page), endsList(page)]) await expect(list).toBeHidden();
        // Put away, the toolbar is two lines and no more, at a computer's width: the piece (its name, Undo and Redo, its
        // file, adding a board), and playing it (Play, how much is in view, how it goes). Nothing has wrapped under either.
        const tops = async (...targets: Locator[]) => Promise.all(targets.map(async (t) => Math.round((await t.boundingBox())!.y)));
        const pieceLine = await tops(page.getByRole('link', { name: 'Back to the start menu' }), page.getByLabel('Name of the piece'), page.getByRole('button', { name: 'Undo' }), saveButton(page), page.getByRole('button', { name: 'Add a board' }));
        expect(new Set(pieceLine).size, `the piece's line: ${pieceLine.join(', ')}`).toBe(1);
        const playingLine = await tops(playButton(page), nextBeat(page), page.getByRole('button', { name: 'Smaller: more of the piece in the window' }), page.getByRole('button', { name: 'Larger: less of the piece in the window' }), page.getByLabel('Tempo'), pieceMore(page));
        expect(new Set(playingLine).size, `Play's line: ${playingLine.join(', ')}`).toBe(1);
        expect((await page.locator('.ens-controls').boundingBox())!.height, 'a card, its word and a little air').toBeLessThanOrEqual(84);
        // The lanes start straight under it.
        expect((await page.locator('.ens-timeline').boundingBox())!.y).toBeLessThanOrEqual(playLine.foot + 24);
        await expect(page.locator('.ens-hearing')).toBeHidden();
        await expect(page.locator('.ens-head-tag')).toHaveCount(0);
        // Before the first beat there is nowhere to go back to, and a beat to go on to.
        await expect(page.getByRole('button', { name: 'Rewind to the start: before the first beat' })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Back a beat' })).toBeDisabled();
        await expect(nextBeat(page)).toBeEnabled();
        // No settings form is on the page until a part is chosen.
        await expect(inspector(page)).toBeHidden();
        // The lanes are one drawing, described beat by beat for whoever cannot see it.
        const canvas = page.locator('canvas.ens-canvas');
        await expect(canvas).toHaveAttribute('role', 'img');
        await expect(canvas).toHaveAccessibleName('The piece: every part, beat by beat');
        await expect(canvas).toHaveAccessibleDescription('Drum: starts on beat 1 Tune: starts on beat 1 Bells: comes in on beat 5 Fruit: starts on beat 1');
        await expect(page.locator('#ens-now li')).toHaveText(['Drum: starts on beat 1', 'Tune: starts on beat 1', 'Bells: comes in on beat 5', 'Fruit: starts on beat 1']);
        // What is worth knowing of the piece is under it: its two tunes are in two keys, and nothing was moved. What may
        // be tried about it is one press away, and so is the page that the tune was written on: the other way to bring the
        // two into one key.
        await expect(page.locator('.ens-notes li')).toHaveText([/^Two keys: "Tune" is in G major; "Bells" is in C\./]);
        await expect(page.locator('.ens-notes li').getByRole('button')).toHaveText(['Try "Bells" in G', 'Edit "Tune"']);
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
        await expect(said(page)).toHaveText('Beat 5 of 8. Drum: a crotchet. Tune: F♯, held 2 beats (beat 2 of 2). Bells: Do, held 2 beats (beat 1 of 2). Fruit: has finished.');
        await step(page, 1);
        await expect(said(page)).toHaveText('Beat 6 of 8. Drum: two quavers. Tune: a rest. Bells: Do, held 2 beats (beat 2 of 2). Fruit: has finished.');
        await expect(page.locator('#ens-now li')).toHaveText(['Drum: two quavers', 'Tune: a rest', 'Bells: Do, held 2 beats (beat 2 of 2)', 'Fruit: has finished']);
        // The focus stays on the button pressed, so a beat is a press and not a hunt.
        await expect(nextBeat(page)).toBeFocused();
        // Back, to the start, and to the end, where there is no beat to go on to.
        await page.getByRole('button', { name: 'Back a beat' }).click();
        await expect(beatLabel(page)).toHaveText('Beat 5 of 8');
        const toStart = page.getByRole('button', { name: 'Rewind to the start: before the first beat' });
        await expect(toStart).toHaveText('Rewind');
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
        // What it is, how long its own music is, where its do is, and where it lies in the piece.
        await expect(kindOf(page)).toHaveText('Bells, 4 beats, in C. Played once, from bar 2, beat 1 to bar 2, beat 4.');
        // Seen, the short half of it; where it lies is for a reader, since the lane itself shows it.
        expect(await kindSeen(page)).toBe('Bells, 4 beats, in C');
        await expect(said(page)).toHaveText('The settings of "Bells" are open.');
        // What a rehearsal changes, in a teacher's words: where it comes in (a bar and a beat of it), what it does when
        // its music ends, what is heard, and how loud it is.
        await expect(inspector(page).getByRole('group', { name: 'Comes in on' })).toBeVisible();
        await expect(field(page, 'bar')).toHaveValue('2');
        await expect(field(page, 'beat')).toHaveValue('1');
        await expect(field(page, 'Repeat: when its music ends').locator('option')).toHaveText(['Play once', 'Repeat', 'Play once, then show rests']);
        await expect(field(page, 'Repeat: when its music ends').locator('option:checked')).toHaveText('Play once');
        await expect(field(page, 'Listen to').locator('option')).toHaveText(['All the parts', 'This part alone', 'The other parts']);
        await expect(field(page, 'Listen to').locator('option:checked')).toHaveText('All the parts');
        await expect(field(page, 'How loud').locator('option')).toHaveText(['Loud', 'Medium', 'Quiet', 'Silent']);
        await expect(field(page, 'How loud').locator('option:checked')).toHaveText('Loud');
        // Five controls and no more, until the rest are asked for: its name, how it is shown, what plays it, and where its do is.
        await expect(inspector(page).locator('input, select')).toHaveCount(5);
        await expect(lookAndSound(page)).toHaveAttribute('aria-expanded', 'false');
        await lookAndSound(page).click();
        await expect(said(page)).toHaveText('The name of "Bells", how it is shown and what plays it are open.');
        await expect(lookAndSound(page)).toBeFocused();
        await expect(field(page, 'Name')).toHaveValue('Bells');
        await expect(field(page, 'Shown as').locator('option')).toHaveText(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Written note cards', 'Stave cards']);
        await expect(field(page, 'Shown as').locator('option:checked')).toHaveText('Bells');
        await expect(field(page, 'Sound').locator('option')).toHaveText(['Bell', 'Xylophone', 'Soft organ (held)']);
        await expect(field(page, 'Key').locator('option')).toHaveText(['C, as it was made', 'G, as "Tune" has']);
        await expect(inspector(page).locator('input, select')).toHaveCount(9);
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
        await expect(field(page, 'Repeat: when its music ends').locator('option:checked')).toHaveText('Repeat');
        await expect(page.locator('.ens-inspector')).toHaveCount(1);
        // What was opened stays open from part to part. The drum is a rhythm: it is played on percussion, it has no key
        // to put anywhere, and since it repeats it says how many times.
        await expect(field(page, 'Name')).toHaveValue('Drum');
        await expect(field(page, 'Sound').locator('option')).toHaveText(['Clap', 'Wood block', 'Claves', 'Hand drum', 'Shaker']);
        await expect(field(page, 'Sound').locator('option:checked')).toHaveText('Hand drum');
        await expect(inspector(page).getByLabel('Key', { exact: true })).toHaveCount(0);
        await expect(field(page, 'How many times').locator('option:checked')).toHaveText('Until the end');
        await expect(kindOf(page)).toHaveText('Rhythm, 4 beats. Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 2, beat 4 (8 beats).');
        // Put away again, they are away for every part.
        await lookAndSound(page).click();
        await expect(said(page)).toHaveText('Its name, look and sound are put away.');
        await expect(inspector(page).getByLabel('Name', { exact: true })).toHaveCount(0);
        await lookAndSound(page).click();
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
        await openMore(page);
        // When it comes in: a bar, and a beat of it.
        await type(page, 'bar', '1');
        await expect(said(page)).toHaveText('"Bells" comes in on the first beat.');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await type(page, 'beat', '3');
        await expect(said(page)).toHaveText('"Bells" comes in on bar 1, beat 3.');
        expect((await piece(page))!.parts[2].entry.at).toBe(2);
        // A bar has four beats here: a fifth is refused beside the box, which is put back.
        await type(page, 'beat', '5');
        await expect(told(page)).toHaveText('A bar of this piece has 4 beats.');
        await expect(told(page)).toHaveClass(/refused/);
        await expect(field(page, 'beat')).toHaveValue('3');
        await type(page, 'bar', '0');
        await expect(told(page)).toHaveText('A part comes in on a whole bar and beat, from bar 1, beat 1.');
        await expect(field(page, 'bar')).toHaveValue('1');
        expect((await piece(page))!.parts[2].entry.at).toBe(2);
        await page.getByRole('button', { name: 'Undo' }).click();
        await type(page, 'bar', '3');
        await expect(said(page)).toHaveText('"Bells" comes in on bar 3, beat 1.');
        await expect(kindOf(page)).toHaveText('Bells, 4 beats, in C. Played once, from bar 3, beat 1 to bar 3, beat 4.');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 12');
        // What it does when its music ends: the owner's three choices.
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Play once, then show rests' });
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
        // A tune written in bars comes in on the first beat of a bar: its bar is to choose, and its beat is not.
        await headOf(page, 'Tune').click();
        await expect(told(page)).toHaveCount(0);
        await expect(field(page, 'bar')).toBeEnabled();
        await expect(field(page, 'beat')).toBeDisabled();
        await expect(field(page, 'beat')).toHaveValue('1');
        await expect(field(page, 'beat')).toHaveAttribute('title', 'It is written in bars, so it comes in on the first beat of a bar.');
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

    test('every part may repeat: the piece keeps its length, as an ending that is said, and says so', async ({ page }) => {
        await open(page);
        await example(page);
        // (The list as it is in the page: it is read here while it is put away, too.)
        const ends = page.locator('.ens-ends select');
        await expect(ends).toBeHidden();
        await headOf(page, 'Tune').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(said(page)).toHaveText('"Tune": repeat.');
        // The fruit may repeat: the bells then say where the piece ends.
        await headOf(page, 'Fruit').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(said(page)).toHaveText('"Fruit": repeat.');
        await expect(ends.locator('option:checked')).toHaveText('When its parts have finished');
        // And then the bells may too. Every part repeats now: the piece keeps the eight beats it had, as an ending that
        // is said, and that is told where the choice was made, and is no refusal.
        await headOf(page, 'Bells').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toHaveText('Every part repeats now, so the piece still ends after bar 2. You can change that in the piece\'s Settings, under "Ends".');
        await expect(told(page)).not.toHaveClass(/refused/);
        await expect(said(page)).toHaveText('"Bells": repeat. Every part repeats now, so the piece still ends after bar 2. You can change that in the piece\'s Settings, under "Ends".');
        await expect(field(page, 'Repeat: when its music ends').locator('option:checked')).toHaveText('Repeat');
        // What is told names the piece's Settings, which were put away: it is on the page now, since it matters now.
        await expect(ends).toBeVisible();
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
        let now = (await piece(page))!;
        expect(now.parts.map((p) => p.entry.whenShorter)).toEqual(['ostinato', 'ostinato', 'ostinato', 'ostinato']);
        expect(now.ends).toBe(8);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        // The ending is the piece's to choose now: there is no part to finish, so that choice is not offered.
        await expect(ends.locator('option:checked')).toHaveText('After bar 2');
        expect(await ends.locator('option').allTextContents()).toEqual(Array.from({ length: 17 }, (_, i) => `After bar ${i + 2}`));
        await ends.selectOption({ label: 'After bar 4' });
        await expect(said(page)).toHaveText('The piece is 16 beats long.');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 16');
        // The drum's four beats are now played four times, and its settings say so.
        await headOf(page, 'Drum').click();
        await expect(kindOf(page)).toHaveText('Rhythm, 4 beats. Repeats until the piece ends: played 4 times, from bar 1, beat 1 to bar 4, beat 4 (16 beats).');
        // The piece made shorter while its last beat is on show: the beat shown is the last beat there now is.
        await step(page, 16);
        await expect(beatLabel(page)).toHaveText('Beat 16 of 16');
        await ends.selectOption({ label: 'After bar 2' });
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        expect(await api(page, 'beat')).toBe(7);
        await expect(nextBeat(page)).toBeDisabled();
        await expectAligned(page, 4, 8, -9);
        // A part taken out of a piece whose parts all repeat: the piece is as long as it was, and nothing more is said.
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        expect(await names(page)).toEqual(['Tune', 'Bells', 'Fruit']);
        await expect(said(page)).toHaveText('"Drum" is taken out. Its board is as it was.');
        await expect(told(page)).toHaveCount(0);
        now = (await piece(page))!;
        expect(now.ends).toBe(8);
        expect(now.parts.map((p) => p.entry.whenShorter)).toEqual(['ostinato', 'ostinato', 'ostinato']);
    });

    test('taking out the last part that ends by itself leaves the piece as long as it was, which is told beside the toolbar; no part that is left is changed', async ({ page }) => {
        await open(page);
        await example(page);
        const remove = async (name: string) => {
            await headOf(page, name).click();
            await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
            await page.getByRole('menuitem', { name: 'Remove' }).click();
        };
        // The fruit and the bells go: the tune still says where the piece ends, and nothing else is said.
        await remove('Fruit');
        await remove('Bells');
        await expect(said(page)).toHaveText('"Bells" is taken out. Its board is as it was.');
        await expect(told(page)).toHaveCount(0);
        expect((await piece(page))!.ends).toBeUndefined();
        await step(page, 8);
        // The tune goes: only the drum is left, and it repeats until the piece ends. The piece keeps its eight beats.
        await remove('Tune');
        expect(await names(page)).toEqual(['Drum']);
        await expect(told(page)).toHaveText('Every part repeats now, so the piece still ends after bar 2. You can change that in the piece\'s Settings, under "Ends".');
        await expect(told(page)).not.toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => !el.closest('.ens-inspector'))).toBe(true);
        await expect(said(page)).toHaveText('"Tune" is taken out. Its board is as it was. Every part repeats now, so the piece still ends after bar 2. You can change that in the piece\'s Settings, under "Ends".');
        const left = (await piece(page))!;
        expect(left.parts.map((p) => [p.name, p.entry.at, p.entry.whenShorter])).toEqual([['Drum', 0, 'ostinato']]);
        expect(left.ends).toBe(8);
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await expect(endsList(page)).toBeVisible();
        await expect(endsList(page).locator('option:checked')).toHaveText('After bar 2');
        await expectAligned(page, 1, 8, -9);
        // Undone, the tune is back and the piece ends when its parts do, as it did.
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.ends).toBeUndefined();
        await expect(endsList(page).locator('option:checked')).toHaveText('When its parts have finished');
    });

    test('a part is moved, copied and removed from one small menu, and moved from its head with Alt and an arrow; moving changes the order shown and nothing else', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        await headOf(page, 'Bells').click();
        const menuButton = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
        await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
        await menuButton.click();
        await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
        const menu = page.getByRole('menu', { name: 'For Bells' });
        await expect(menu.getByRole('menuitem')).toHaveText(['Up', 'Down', 'Copy', 'Remove']);
        expect(await menu.getByRole('menuitem').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent))).toEqual(['Move up', 'Move down', 'Make a copy', 'Remove']);
        // The arrows go from one choice to the next and round, along the row as it is seen and up and down as in any
        // menu; Escape puts the menu away and hands the focus back.
        await expect(menu).toHaveAttribute('aria-orientation', 'horizontal');
        await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeFocused();
        for (const [key, to] of [['ArrowRight', 'Move down'], ['ArrowRight', 'Make a copy'], ['ArrowLeft', 'Move down'], ['ArrowLeft', 'Move up'], ['ArrowLeft', 'Remove'], ['ArrowRight', 'Move up']] as const) {
            await page.keyboard.press(key);
            await expect(menu.getByRole('menuitem', { name: to }), key).toBeFocused();
        }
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
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeEnabled();
        await headOf(page, 'Fruit').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeEnabled();
        await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeDisabled();
        await headOf(page, 'Drum').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        // A copy is the lane under its original, with a name of its own.
        await page.getByRole('menuitem', { name: 'Make a copy' }).click();
        expect(await names(page)).toEqual(['Drum', 'Drum 2', 'Bells', 'Tune', 'Fruit']);
        await expect(said(page)).toHaveText('"Drum" is copied as "Drum 2", in the lane under it.');
        // Removed: the part is gone, its settings are put away, and the board it came from is not touched.
        await headOf(page, 'Drum 2').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        await expect(inspector(page)).toBeHidden();
        await expect(said(page)).toHaveText('"Drum 2" is taken out. Its board is as it was.');
        // A press elsewhere puts an open menu away.
        await headOf(page, 'Tune').click();
        const tuneMenu = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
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
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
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
        // How it is shown is open without being asked for: that is where this is mended. It stays open once it has been.
        await expect(lookAndSound(page)).toHaveAttribute('aria-expanded', 'true');
        const shown = field(page, 'Shown as');
        await expect(shown.locator('option:checked')).toHaveText('Cannot be shown as it is set');
        await expect(shown.locator('option:checked')).toBeDisabled();
        await expect(shown.locator('option:enabled')).toHaveText(['Notes on a line', 'Syllables']);
        await shown.selectOption({ label: 'Syllables' });
        await expect(said(page)).toHaveText('"Drum" is shown as syllables.');
        await expect(inspector(page).locator('.ens-why')).toHaveCount(0);
        await expect(shown.locator('option')).toHaveText(['Notes on a line', 'Syllables']);
        expect((await piece(page))!.parts[0].shown).toEqual({ as: 'cards', set: 'syllables' });
    });

    test('leaving with a piece the device could not keep asks first; staying keeps the piece', async ({ page }) => {
        // (A piece the device has kept is not asked about: "Ensemble: a piece is kept", below.)
        await noStorage(page);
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

test.describe('Ensemble: hearing the piece', () => {
    test.use({ viewport: COMPUTER });
    const tempo = async (page: Page, to: string) => { await page.getByLabel('Tempo').fill(to); await page.getByLabel('Tempo').press('Enter'); };
    /** Every change of the words that say which beat is on show, with when it was made. */
    const watchBeats = (page: Page) => page.evaluate(() => {
        const label = document.querySelector('#ens-beat')!;
        // What it says now is the first: only a change from it is another.
        const seen: { text: string; at: number }[] = [{ text: label.textContent ?? '', at: performance.now() }];
        (window as any).__beatsSeen = seen;
        new MutationObserver(() => {
            const text = label.textContent ?? '';
            if (seen.length === 0 || seen[seen.length - 1].text !== text) seen.push({ text, at: performance.now() });
        }).observe(label, { childList: true, characterData: true, subtree: true });
    });
    const beatsSeen = (page: Page) => page.evaluate(() => (window as any).__beatsSeen as { text: string; at: number }[]);
    const ended = (page: Page) => expect(said(page)).toHaveText('The piece has ended.', { timeout: 30_000 });

    test('Play counts the piece in and plays it to its end, the lanes following beat by beat; then it is back before its first beat @smoke', async ({ page }) => {
        await open(page);
        await example(page);
        await tempo(page, '160');
        await watchBeats(page);
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await expect(playButton(page)).toBeFocused();
        await expect(said(page)).toHaveText('Counting in: 4.');
        await ended(page);
        await expect(playButton(page)).toHaveText('Play');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        expect(await api(page, 'beat')).toBe(-1);
        // The count-in, counted; then every beat of the piece in turn; then back before the first.
        const seen = await beatsSeen(page);
        expect(seen.map((s) => s.text)).toEqual([
            'Before beat 1 of 8', ...[1, 2, 3, 4].map((n) => `Count-in: ${n} of 4`), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Beat ${n} of 8`), 'Before beat 1 of 8',
        ]);
        // At 160 beats a minute a beat is three eighths of a second: each follows the one before by about that, and
        // the twelve of them take four and a half seconds, not a count that drifts.
        const beats = seen.slice(1);
        for (let i = 1; i < 12; i++) {
            const gap = beats[i].at - beats[i - 1].at;
            expect(gap, `${beats[i].text} after ${beats[i - 1].text}`).toBeGreaterThan(175);
            expect(gap, `${beats[i].text} after ${beats[i - 1].text}`).toBeLessThan(575);
        }
        expect(Math.abs(beats[12].at - beats[0].at - 4500)).toBeLessThan(350);
        // What was given to be heard: the whole piece from its count-in, every part, each beat where the piece's one
        // tempo puts it. Something sounds in every beat (the steady beat is on).
        const heard = (await played(page))!;
        expect(heard.from).toBe(-1);
        expect(heard.hear).toBe(null);
        expect(heard.beats.map((b) => b.beat)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
        heard.beats.forEach((b, i) => expect(b.at).toBeCloseTo(i * 0.375, 9));
        expect(heard.ends).toBeCloseTo(4.5, 9);
        expect(heard.seconds).toBeGreaterThan(heard.ends);
        for (const b of heard.beats) expect(b.peak, `beat ${b.beat}`).toBeGreaterThan(0.05);
    });

    test('the eight beats, heard: each part alone sounds where its lane shows it; the note held over the bar line is not struck again as the bells come in', async ({ page }) => {
        await open(page);
        await example(page);
        // The parts' own sounds and nothing else: no count-in, and no steady beat under them.
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await countInList(page).selectOption({ label: 'None' });
        await expect(said(page)).toHaveText('The piece has no count-in.');
        /** How loud a part is in each of the eight beats when it is heard alone: what Play gives to be heard, read as it is given. */
        const alone = async (name: string): Promise<number[]> => {
            await headOf(page, name).click();
            await field(page, 'Listen to').selectOption({ label: 'This part alone' });
            await expect(said(page)).toHaveText(`Hearing "${name}" alone.`);
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            const heard = (await played(page))!;
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Play');
            // Paused at once, it may not have reached its first beat: "Rewind" has nothing to do then, and is off.
            const toStart = page.getByRole('button', { name: 'Rewind to the start: before the first beat' });
            if ((await api<number>(page, 'beat')) >= 0) await toStart.click();
            else await expect(toStart).toHaveAttribute('aria-disabled', 'true');
            await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
            // The whole piece from its first beat, at the piece's own tempo: 80, three quarters of a second a beat.
            expect(heard.from).toBe(-1);
            expect(heard.beats.map((b) => b.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
            heard.beats.forEach((b, i) => expect(b.at).toBeCloseTo(i * 0.75, 9));
            return heard.beats.map((b) => b.peak);
        };
        const drum = await alone('Drum'), tune = await alone('Tune'), bells = await alone('Bells'), fruit = await alone('Fruit');
        // A sound struck in a beat is this loud; one still ringing from an earlier beat is several times quieter.
        const struck = (peak: number) => peak > 0.15;
        // The drum's four beats (ta, ta-di, and ta-a held for two) are played twice and no more: it repeats exactly once.
        expect(drum.map(struck), 'the drum').toEqual([true, true, true, false, true, true, true, false]);
        drum.slice(4).forEach((peak, i) => expect(peak, `the drum's second time, beat ${i + 5}`).toBeCloseTo(drum[i], 6));
        // The fruit (beet, cherry, a Shh, avocado) have finished after beat four: nothing of them from beat five.
        expect(fruit.map(struck), 'the fruit').toEqual([true, true, false, true, false, false, false, false]);
        expect(fruit.slice(4), 'the fruit, finished').toEqual([0, 0, 0, 0]);
        // The bells wait for four beats, in silence, and come in on beat five.
        expect(bells.slice(0, 4), 'the bells, waiting').toEqual([0, 0, 0, 0]);
        expect(struck(bells[4]), 'the bells come in on beat five').toBe(true);
        // Beat five: the tune's F sharp, struck on beat four and tied over the bar line, sounds on and is not struck again.
        expect(tune.map(struck), 'the tune').toEqual([true, true, false, true, false, false, true, false]);
        expect(tune[4], 'the tied note is still sounding on beat five').toBeGreaterThan(0.01);
        expect(tune[4], 'and is not struck again').toBeLessThan(tune[3] / 3);
        // Beat six: the drum plays, the tune rests, the bell struck on beat five sounds on, and the fruit have finished.
        expect(struck(drum[5]), 'beat six: the drum plays').toBe(true);
        expect(tune[5], 'beat six: the tune rests').toBeLessThan(0.01);
        expect(bells[5], 'beat six: the bell sounds on').toBeGreaterThan(0.01);
        expect(bells[5], 'beat six: the bell is not struck again').toBeLessThan(bells[4] / 3);
        expect(fruit[5], 'beat six: the fruit have finished').toBe(0);
        // Together, every part: what is heard in a beat is no quieter than its loudest part there, nothing left out.
        await page.getByRole('button', { name: 'All: hear all the parts' }).click();
        await playButton(page).click();
        const all = (await played(page))!;
        await playButton(page).click();
        expect(all.hear).toBe(null);
        all.beats.forEach((b, i) => expect(b.peak, `together, beat ${i + 1}`).toBeGreaterThanOrEqual(Math.max(drum[i], tune[i], bells[i], fruit[i]) * 0.5));
        expect(all.beats.map((b) => struck(b.peak)), 'together').toEqual([true, true, true, true, true, true, true, false]);
    });

    test('Pause stops on the beat reached and Play goes on from it, with no count-in; a press on another beat while it plays goes on from there', async ({ page }) => {
        await noStorage(page);                                                                  // so that leaving asks, at the end
        await open(page);
        await example(page);
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await expect(said(page)).toHaveText('The piece has no count-in.');
        await playButton(page).click();
        await expect(said(page)).toHaveText('Playing.');
        // With no count-in the first beat sounds at once.
        await expect(beatLabel(page)).toHaveText(/^Beat [1-8] of 8$/);
        await expect(beatLabel(page)).not.toHaveText('Beat 1 of 8');
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Play');
        const at = (await api<number>(page, 'beat'));
        expect(at).toBeGreaterThanOrEqual(1);
        await expect(said(page)).toHaveText(`Paused: beat ${at + 1} of 8.`);
        // Paused, it stays where it is.
        await page.waitForTimeout(1200);
        expect(await api(page, 'beat')).toBe(at);
        await expect(beatLabel(page)).toHaveText(`Beat ${at + 1} of 8`);
        expect(await api(page, 'playing')).toEqual({ playing: false, counting: null });
        // Play goes on from that beat: the sound given is the piece from there, its first beat that one, at once.
        await playButton(page).click();
        let heard = (await played(page))!;
        expect(heard.from).toBe(at);
        expect(heard.beats[0]).toMatchObject({ beat: at, at: 0 });
        expect(heard.beats).toHaveLength(8 - at);
        // A press on the ruler while it plays: it plays on from the beat pressed. The last beat here, so that it ends.
        const last = await cell(page, 0, 7);
        await page.mouse.click(last.x + last.width / 2, last.top - last.ruler / 2);
        await expect(playButton(page)).toHaveText('Pause');
        heard = (await played(page))!;
        expect(heard.from).toBe(7);
        expect(heard.beats.map((b) => b.beat)).toEqual([7]);
        await ended(page);
        // Played again, and sent to the start while it plays: it starts again from the top.
        await playButton(page).click();
        await expect(beatLabel(page)).not.toHaveText('Before beat 1 of 8');
        await expect(beatLabel(page)).not.toHaveText('Beat 1 of 8');
        await page.getByRole('button', { name: 'Rewind to the start: before the first beat' }).click();
        heard = (await played(page))!;
        expect(heard.from).toBe(-1);
        expect(heard.beats).toHaveLength(8);
        await expect(playButton(page)).toHaveText('Pause');
        // Leaving asks first (this device has not kept the piece), and the piece is not left playing behind the question.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await expect(page.getByRole('dialog', { name: 'Leave this piece?' })).toBeVisible();
        expect(await api(page, 'playing')).toMatchObject({ playing: false });
        await page.getByRole('dialog').getByRole('button', { name: 'Stay here' }).click();
        await expect(playButton(page)).toHaveText('Play');
    });

    test('what is heard is a choice of three: every part, one part alone, or the others without it. Every lane goes on showing its part, and the piece is not changed', async ({ page }) => {
        await open(page);
        await example(page);
        await tempo(page, '160');
        // The steady beat off, so that what is heard in a beat is the parts'. The count-in is still heard.
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await expect(said(page)).toHaveText('The steady beat is off. The count-in is still heard.');
        const before = (await piece(page))!;
        await headOf(page, 'Bells').click();
        const drawing = await api<string>(page, 'shown');
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await expect(said(page)).toHaveText('Hearing "Bells" alone.');
        await expect(field(page, 'Listen to')).toBeFocused();
        // Said beside Play, where it is seen whatever part's settings are open, with the way back to every part.
        const hearing = page.locator('.ens-hearing');
        await expect(hearing).toBeVisible();
        await expect(hearing).toContainText('Hearing "Bells" alone.');
        expect(await hearing.evaluate((el) => !!el.closest('.ens-transport'))).toBe(true);
        // The parts that are not heard say so on their heads, with a picture and a reader's words; their lanes are drawn as they were.
        expect(await notHeardOn(page)).toEqual(['Not heard', 'Not heard', '', 'Not heard']);
        await expect(headOf(page, 'Drum')).toHaveAccessibleName('Drum: Rhythm, 4 beats. Sound: Hand drum. Repeats. Not heard now. Settings');
        expect(await api<string>(page, 'shown')).toBe(drawing);
        // It is no step: the piece is as it was, and Undo would undo the steady beat, not this.
        expect(await piece(page)).toEqual(before);
        expect(await api(page, 'hear')).toEqual({ only: 'part-3' });
        await playButton(page).click();
        await expect(said(page)).toHaveText('Hearing "Bells" alone. Counting in: 4.');
        await ended(page);
        let heard = (await played(page))!;
        expect(heard.hear).toEqual({ only: 'part-3' });
        // The count-in is heard; then nothing for four beats, while the bells wait; then the bells, to the end.
        expect(heard.beats.map((b) => [b.beat, b.peak > 0.02])).toEqual([[-4, true], [-3, true], [-2, true], [-1, true], [0, false], [1, false], [2, false], [3, false], [4, true], [5, true], [6, true], [7, true]]);
        for (const b of heard.beats.slice(4, 8)) expect(b.peak).toBe(0);
        // The others, without it: the bells' group plays against the rest. The rest sound from the first beat.
        await field(page, 'Listen to').selectOption({ label: 'The other parts' });
        await expect(said(page)).toHaveText('Hearing the others, without "Bells".');
        expect(await notHeardOn(page)).toEqual(['', '', 'Not heard', '']);
        await playButton(page).click();
        await ended(page);
        heard = (await played(page))!;
        expect(heard.hear).toEqual({ without: 'part-3' });
        expect(heard.beats.find((b) => b.beat === 0)!.peak).toBeGreaterThan(0.05);
        // As long a track whatever is heard of it: one length for every group's practice.
        const without = heard.seconds;
        // Another part's settings say what is being heard, since that is what is heard; and one press hears every part.
        await headOf(page, 'Drum').click();
        await expect(field(page, 'Listen to').locator('option:checked')).toHaveText('The others, without "Bells"');
        await expect(field(page, 'Listen to').locator('option:checked')).toBeDisabled();
        await page.getByRole('button', { name: 'All: hear all the parts' }).click();
        await expect(said(page)).toHaveText('Hearing all the parts.');
        await expect(hearing).toBeHidden();
        await expect(page.locator('.ens-head-tag')).toHaveCount(0);
        await expect(field(page, 'Listen to').locator('option:checked')).toHaveText('All the parts');
        expect(await api(page, 'hear')).toBe(null);
        await playButton(page).click();
        await ended(page);
        heard = (await played(page))!;
        expect(heard.hear).toBe(null);
        expect(heard.seconds).toBe(without);
        // A part heard alone and then taken out of the piece: every part is heard again, and nothing says otherwise.
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await expect(hearing).toContainText('Hearing "Drum" alone.');
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(hearing).toBeHidden();
        expect(await api(page, 'hear')).toBe(null);
        await expect(page.locator('.ens-head-tag')).toHaveCount(0);
    });

    test('a change made while the piece plays is heard from where the sound had got to, and nothing done while it plays is lost when it ends', async ({ page }) => {
        await open(page);
        await example(page);
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await playButton(page).click();
        await expect(beatLabel(page)).not.toHaveText('Before beat 1 of 8');
        // Choosing a part changes nothing that is heard: the piece plays on, the sound it was given still the one playing.
        await headOf(page, 'Drum').click();
        expect(await played(page)).toMatchObject({ from: -1, nth: 1 });
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        // A part made quiet while it plays: the piece is given again, as it now is, from where its sound had got to.
        // The beat it is in began before the new sound does: it is not begun again.
        await field(page, 'How loud').selectOption({ label: 'Quiet' });
        await expect(said(page)).toHaveText('"Drum" is quiet.');
        const quiet = (await played(page))!;
        expect(quiet.nth).toBe(2);
        expect(quiet.from).toBeGreaterThanOrEqual(0);
        expect(quiet.beats[0].beat).toBe(quiet.from);
        expect(quiet.beats[0].at).toBeLessThanOrEqual(0);
        expect(quiet.into).toBeGreaterThanOrEqual(quiet.from);
        expect(quiet.into).toBeLessThan(quiet.from + 1);
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        await expect(playButton(page)).toHaveText('Pause');
        // What is heard, chosen while it plays: heard at once, from the beat reached; and every part again.
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        const alone = (await played(page))!;
        expect(alone.nth).toBe(3);
        expect(alone.hear).toEqual({ only: 'part-1' });
        expect(alone.from).toBeGreaterThanOrEqual(quiet.from);
        await field(page, 'Listen to').selectOption({ label: 'All the parts' });
        expect(await played(page)).toMatchObject({ hear: null, nth: 4 });
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        // A box being typed in while the piece plays keeps what is typed and keeps the focus, beat after beat.
        const box = page.getByLabel('Tempo');
        await box.fill('16');
        const typedAt = await api<number>(page, 'beat');
        await expect.poll(() => api<number>(page, 'beat')).not.toBe(typedAt);
        await expect(box).toBeFocused();
        await expect(box).toHaveValue('16');
        await box.pressSequentially('0');
        await box.press('Enter');
        await expect(said(page)).toHaveText('The tempo is 160 beats a minute.');
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        await expect(said(page)).toHaveText('The piece has ended.', { timeout: 30_000 });
        // Ended, everything done while it played is as it was done: the drum is quiet and the tempo is 160.
        const after = (await piece(page))!;
        expect(after.tempo).toBe(160);
        expect(after.parts[0].sound).toMatchObject({ volume: 30, muted: false });
        await expect(box).toHaveValue('160');
        await expect(field(page, 'How loud').locator('option:checked')).toHaveText('Quiet');
        // And each can still be undone, one at a time.
        await page.locator('.ens-scroll').focus();
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.tempo).toBe(80);
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.parts[0].sound.volume).toBe(100);
    });

    test('what is played is the piece as it now is: a part brought in earlier after the piece has been played is heard from where it now comes in', async ({ page }) => {
        await open(page);
        await example(page);
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await countInList(page).selectOption({ label: 'None' });
        await headOf(page, 'Bells').click();
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        /** The bells alone, beat by beat, as Play gives them; paused at once. */
        const bells = async (): Promise<number[]> => {
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            const heard = (await played(page))!;
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Play');
            if ((await api<number>(page, 'beat')) >= 0) await page.getByRole('button', { name: 'Rewind to the start: before the first beat' }).click();
            expect(heard.from).toBe(-1);
            return heard.beats.map((b) => b.peak);
        };
        // As the example is made, they wait four beats and are struck on the fifth.
        const waited = await bells();
        expect(waited.slice(0, 4)).toEqual([0, 0, 0, 0]);
        expect(waited[4]).toBeGreaterThan(0.15);
        // Brought in on the first beat: played again, that is where they are struck, and they have finished by the fifth.
        await inspector(page).getByLabel('bar', { exact: true }).fill('1');
        await inspector(page).getByLabel('bar', { exact: true }).press('Enter');
        await expect(said(page)).toHaveText('"Bells" comes in on the first beat.');
        const early = await bells();
        expect(early[0]).toBeGreaterThan(0.15);
        expect(early[2]).toBeGreaterThan(0.15);
        expect(early[4]).toBeLessThan(early[2] / 3);
        // And undone, they wait again.
        await page.getByRole('button', { name: 'Undo' }).click();
        const again = await bells();
        expect(again.slice(0, 4)).toEqual([0, 0, 0, 0]);
        expect(again[4]).toBeGreaterThan(0.15);
    });

    test('what is set once for the piece is a step like any other: undone, each list shows what the piece has again', async ({ page }) => {
        await open(page);
        await example(page);
        await openPiece(page);
        const chosen = (list: ReturnType<typeof countInList>) => list.locator('option:checked');
        await expect(chosen(countInList(page))).toHaveText('1 bar');
        await expect(chosen(steadyList(page))).toHaveText('On');
        await expect(chosen(endsList(page))).toHaveText('When its parts have finished');
        await countInList(page).selectOption({ label: '2 bars' });
        await expect(said(page)).toHaveText('The piece is counted in for 8 beats.');
        await steadyList(page).selectOption({ label: 'Off' });
        await endsList(page).selectOption({ label: 'After bar 4' });
        expect(await piece(page)).toMatchObject({ countIn: 8, beat: false, ends: 16 });
        const undo = page.getByRole('button', { name: 'Undo' });
        // One at a time, last first; the list a teacher has just used is the one that goes back.
        await undo.click();
        await expect(chosen(endsList(page))).toHaveText('When its parts have finished');
        await expect(chosen(steadyList(page))).toHaveText('Off');
        await undo.click();
        await expect(chosen(steadyList(page))).toHaveText('On');
        await expect(chosen(countInList(page))).toHaveText('2 bars');
        await undo.click();
        await expect(chosen(countInList(page))).toHaveText('1 bar');
        expect(await piece(page)).toMatchObject({ countIn: 4, beat: true });
        expect((await piece(page))!.ends).toBeUndefined();
        // And done again, each shows what was chosen.
        const redo = page.getByRole('button', { name: 'Redo' });
        await redo.click();
        await redo.click();
        await redo.click();
        await expect(chosen(countInList(page))).toHaveText('2 bars');
        await expect(chosen(steadyList(page))).toHaveText('Off');
        await expect(chosen(endsList(page))).toHaveText('After bar 4');
    });

    test('a board brought in while the piece plays, and a step undone while it plays, are heard from the beat reached', async ({ page }) => {
        const SHAKER = cardBoard('shaker.json', 'syllables', [['ta'], ['ta'], ['ta'], ['ta']], { title: 'My Syllable board', instrument: 'shaker' });
        await open(page);
        await example(page);
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await playButton(page).click();
        await expect(beatLabel(page)).not.toHaveText('Before beat 1 of 8');
        expect(await played(page)).toMatchObject({ from: -1, nth: 1 });
        // A fifth part, added as the piece plays: the piece is given again with it in, from the beat it had reached.
        await bring(page, SHAKER);
        await expect(heads(page)).toHaveCount(5);
        const withIt = (await played(page))!;
        expect(withIt.nth).toBe(2);
        expect(withIt.from).toBeGreaterThanOrEqual(0);
        expect(withIt.beats[0].beat).toBe(withIt.from);
        expect(withIt.beats[0].at).toBeLessThanOrEqual(0);
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        // Undone as it plays: given again without it, from the beat reached by then.
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(heads(page)).toHaveCount(4);
        const without = (await played(page))!;
        expect(without.nth).toBe(3);
        expect(without.from).toBeGreaterThanOrEqual(withIt.from);
        expect(without.beats[0].beat).toBe(without.from);
        expect(without.beats[0].at).toBeLessThanOrEqual(0);
        expect(await api(page, 'playing')).toMatchObject({ playing: true });
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Play');
    });

    test('a proposal pressed after the piece has changed is the one it now says, not the one it said before', async ({ page }) => {
        const HIGH = cardBoard('high.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 62 });
        await open(page);
        await example(page);
        await bring(page, HIGH);
        await expect(heads(page)).toHaveCount(5);
        // Three tunes in three places. The place met first is the tune's, G, so each set of bells is offered that.
        await expect(page.locator('.ens-try')).toHaveText(['Try "Bells" in G', 'Try "high" in G']);
        const high = page.locator('[data-key="try:part-5"]');
        await high.evaluate((b) => { (b as unknown as { marked: boolean }).marked = true; });
        // The tune taken out: the place met first is now the bells', C, and "high" is offered that. It is the button
        // that was there, saying something else.
        await headOf(page, 'Tune').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(heads(page)).toHaveCount(4);
        await expect(page.locator('.ens-try')).toHaveText(['Try "high" in C']);
        expect(await high.evaluate((b) => (b as unknown as { marked?: boolean }).marked), 'the same button').toBe(true);
        // Pressed, it does what it says now: the key of C, its do the C nearest to where "high" was made.
        await high.click();
        const moved = (await piece(page))!.parts.find((p) => p.name === 'high')!;
        expect(moved.tonic).toBe(60);
        await expect(told(page)).toHaveText('"high" is now in C here (made in D). Its own music is not changed, and Undo puts it back.');
        await expect(page.locator('.ens-notes li')).toHaveCount(0);
    });

    test('what plays a part and how loud it is are words to choose from; a silent part\'s lane is shown as it was', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Drum').click();
        await openMore(page);
        await field(page, 'Sound').selectOption({ label: 'Claves' });
        await expect(said(page)).toHaveText('"Drum" is played on: Claves.');
        expect((await piece(page))!.parts[0].sound.voice).toBe('claves');
        const drawing = await api<string>(page, 'shown');
        await field(page, 'How loud').selectOption({ label: 'Silent' });
        await expect(said(page)).toHaveText('"Drum" is silent. Its lane still shows what its group plays.');
        // Silent is the part's own sound switched off, at the level it had, to come back to.
        expect((await piece(page))!.parts[0].sound).toEqual({ voice: 'claves', volume: 100, muted: true, solo: false });
        expect(await notHeardOn(page)).toEqual(['Not heard', '', '', '']);
        expect(await api<string>(page, 'shown')).toBe(drawing);
        await field(page, 'How loud').selectOption({ label: 'Medium' });
        await expect(said(page)).toHaveText('"Drum" is medium.');
        expect((await piece(page))!.parts[0].sound).toEqual({ voice: 'claves', volume: 60, muted: false, solo: false });
        await expect(page.locator('.ens-head-tag')).toHaveCount(0);
        // A tune is played on a sound that has its pitches: no percussion is offered for it.
        await headOf(page, 'Tune').click();
        await expect(field(page, 'Sound').locator('option')).toHaveText(['Bell', 'Xylophone', 'Soft organ (held)']);
        await field(page, 'Sound').selectOption({ label: 'Soft organ (held)' });
        await expect(said(page)).toHaveText('"Tune" is played on: Soft organ (held).');
        expect((await piece(page))!.parts[1].sound.voice).toBe('organ');
    });

    test('where the tunes of a piece are not in one key, what may be tried is one press, is said, and can be put back; nothing is moved without it', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        expect(before.parts[2].tonic).toBeUndefined();
        await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
        // Told beside the toolbar, since the bells' cards are the same cards: there is nothing else to show for it.
        await expect(told(page)).toHaveText('"Bells" is now in G here (made in C). Its own music is not changed, and Undo puts it back.');
        await expect(told(page)).not.toHaveClass(/refused/);
        await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
        const moved = (await piece(page))!;
        // The G above middle C, where the tune's own do sounds: in G it is that one pitch, however the lane is drawn.
        expect(moved.parts[2].tonic).toBe(67);
        // Only that: the bells' own music, and every other part, are as they were.
        expect({ ...moved, parts: moved.parts.map((p) => { const { tonic: _moved, ...rest } = p; return rest; }) }).toEqual(before);
        await expect(page.locator('.ens-notes li')).toHaveCount(0);
        // Its settings say where its do is now and where it was made, and offer both.
        await headOf(page, 'Bells').click();
        await expect(kindOf(page)).toHaveText('Bells, 4 beats, in G here (made in C). Played once, from bar 2, beat 1 to bar 2, beat 4.');
        expect(await kindSeen(page)).toBe('Bells, 4 beats, in G here (made in C)');
        await openMore(page);
        await expect(field(page, 'Key').locator('option:checked')).toHaveText('G, as "Tune" has');
        await field(page, 'Key').selectOption({ label: 'C, as it was made' });
        await expect(said(page)).toHaveText('"Bells": in C. Its own music is not changed.');
        expect(await piece(page)).toEqual(before);
        await expect(page.locator('.ens-notes li')).toHaveCount(1);
        // The tune is written on the stave, which has no line for its notes from C: nothing is offered for it.
        await headOf(page, 'Tune').click();
        await expect(inspector(page).getByLabel('Key', { exact: true })).toHaveCount(0);
        await expect(kindOf(page)).toContainText('Tune on the stave, 8 beats, in G major.');
        expect(await kindSeen(page)).toBe('Tune on the stave, 8 beats, in G major');
        // A rhythm has no key, and says nothing of one.
        await headOf(page, 'Drum').click();
        await expect(kindOf(page)).toHaveText('Rhythm, 4 beats. Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 2, beat 4 (8 beats).');
    });
});

test.describe('Ensemble: what is not known of a part is not made up', () => {
    test.use({ viewport: COMPUTER });
    /** Written note cards: C, E and G. Pitches as they are written, with no do and no key. */
    const NOTES = cardBoard('My Pitch card board.json', 'pitches', [['pitch-c4', 1], ['pitch-e4', 1], ['pitch-g4', 2]], { title: 'My Pitch card board' });

    test('written pitches have no do: they join a piece of tunes with none assumed for them, nothing is offered to move them, and what is said of the keys is said of the tunes that have one', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        await bring(page, NOTES);
        await expect(heads(page)).toHaveCount(5);
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit', 'Note cards']);
        const arr = (await piece(page))!;
        // Nothing has been given to it, and nothing else has been changed to suit it.
        expect(arr.parts[4].tonic).toBeUndefined();
        expect((arr.parts[4] as unknown as { music: { tonal: string; definition: { tonic: number } } }).music.tonal).toBe('written');
        expect(arr.parts.slice(0, 4)).toEqual(before.parts);
        // The note about keys is about the two tunes that have one. Nothing is claimed of how the written pitches sound with them.
        await expect(page.locator('.ens-notes li')).toHaveCount(1);
        await expect(page.locator('.ens-notes li')).toContainText('Two keys: "Tune" is in G major; "Bells" is in C.');
        await expect(page.locator('.ens-notes li')).not.toContainText('Note cards');
        // What may be tried is the bells' do, as before: nothing is proposed for the written pitches.
        await expect(page.locator('.ens-try')).toHaveText(['Try "Bells" in G']);
        // Its settings say what it is, and offer no key to choose.
        await headOf(page, 'Note cards').click();
        await expect(kindOf(page)).toHaveText('Written note cards, 4 beats, written pitches, with no key. Played once, from bar 1, beat 1 to bar 1, beat 4.');
        expect(await kindSeen(page)).toBe('Written note cards, 4 beats, written pitches, with no key');
        // Which file it came from is with its name, for whoever gives it another.
        await expect(fromFile(page)).toHaveCount(0);
        await openMore(page);
        await expect(fromFile(page)).toHaveText('From the file "My Pitch card board.json".');
        await expect(fromFile(page)).toBeInViewport({ ratio: 1 });
        await expect(field(page, 'Name')).toBeVisible();
        await expect(inspector(page).getByLabel('Key', { exact: true })).toHaveCount(0);
        // It is a tune all the same: it is played on a sound that has its pitches, and no percussion is offered for it.
        await expect(field(page, 'Sound').locator('option')).toHaveText(['Bell', 'Xylophone', 'Soft organ (held)']);
        // The bells put on G, as proposed: the written pitches are not moved with them.
        await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
        const moved = (await piece(page))!;
        expect(moved.parts[2].tonic).toBe(67);
        expect(moved.parts[4]).toEqual(arr.parts[4]);
        await expect(page.locator('.ens-notes li')).toHaveCount(0);
        // A rhythm joins with no key asked for or given.
        expect(moved.parts[0].tonic).toBeUndefined();
        expect(moved.parts[3].tonic).toBeUndefined();
    });

    test('no pitch is named beside bells: written note cards are shown as the same notes on the stave, their settings say so and why, and they are note cards again once no part is in do re mi', async ({ page }) => {
        const pictures: string[] = [];
        page.on('request', (r) => { const card = /\/((?:pitch|staff)-[a-g]\d(?:-bare)?)-[\w-]{8}\.jpg$/.exec(r.url()); if (card) pictures.push(card[1]); });
        const SAYS = 'Shown on the stave, with no pitch names, because the piece has do re mi in it.';
        const ways = () => field(page, 'Shown as').locator('option').allTextContents();
        await open(page);
        await bring(page, NOTES);
        await expect(heads(page)).toHaveCount(1);
        expect(await headPictures(page)).toEqual(['pitch-c4.jpg']);
        await headOf(page, 'Note cards').click();
        await expect(inspector(page)).not.toContainText('on the stave');
        await openMore(page);
        expect(await ways()).toEqual(['The stave', 'Syllables', 'Written note cards', 'Stave cards']);
        await expect.poll(() => [...new Set(pictures)].sort()).toEqual(['pitch-c4', 'pitch-e4', 'pitch-g4']);

        await bring(page, TWO_NOTES);
        await expect(heads(page)).toHaveCount(2);
        // The lane's own picture is the note on the stave, and so are its cards. What the part is set to is still its own.
        expect(await headPictures(page)).toEqual(['staff-c4-bare.jpg', 'do.jpg']);
        await expect.poll(() => pictures.filter((card) => card.startsWith('staff')).filter((card, i, all) => all.indexOf(card) === i).sort()).toEqual(['staff-c4-bare', 'staff-e4-bare', 'staff-g4-bare']);
        await expect(inspector(page).getByText(SAYS), 'in its settings, open since before the bells came').toBeVisible();
        await expect(field(page, 'Shown as').locator('option:checked')).toHaveText('Written note cards');
        expect((await piece(page))!.parts[0].shown).toEqual({ as: 'cards', set: 'pitches' });
        // Shown another way, they are not offered again while the bells are there; and a stave there has no names under it.
        await field(page, 'Shown as').selectOption({ label: 'Stave cards' });
        await expect(inspector(page).getByText(SAYS)).toHaveCount(0);
        expect(await ways()).toEqual(['The stave', 'Syllables', 'Stave cards']);
        expect(await headPictures(page)).toEqual(['staff-c4-bare.jpg', 'do.jpg']);
        // That their names are left off there is said with how they are shown, of the stave as of its cards, and not of
        // the syllables, which have none.
        const LOST = 'Shown with no pitch names, because the piece has do re mi in it.';
        await expect(inspector(page).getByText(LOST)).toBeVisible();
        await field(page, 'Shown as').selectOption({ label: 'The stave' });
        await expect(inspector(page).getByText(LOST)).toBeVisible();
        // With the settings put away it is not said: the notes are the ones chosen, and all there.
        const settings = inspector(page).getByRole('button', { name: 'Settings: name, look and sound' });
        await settings.press('Enter');
        await expect(field(page, 'Shown as')).toHaveCount(0);
        await expect(inspector(page).getByText(LOST)).toHaveCount(0);
        await settings.press('Enter');
        await field(page, 'Shown as').selectOption({ label: 'Syllables' });
        await expect(inspector(page)).not.toContainText('no pitch names');
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo' }).click();
        await expect(field(page, 'Shown as').locator('option:checked')).toHaveText('Written note cards');
        // With the settings put away, cards that are not the ones chosen are still said to be so.
        await settings.click();
        await expect(field(page, 'Shown as')).toHaveCount(0);
        await expect(inspector(page).getByText(SAYS)).toBeVisible();
        await settings.click();

        await headOf(page, 'Bells').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(heads(page)).toHaveCount(1);
        expect(await headPictures(page)).toEqual(['pitch-c4.jpg']);
        await headOf(page, 'Note cards').click();
        await expect(inspector(page)).not.toContainText('on the stave');
        expect(await ways()).toEqual(['The stave', 'Syllables', 'Written note cards', 'Stave cards']);
    });
});

test.describe('Ensemble: where a part lies in the piece', () => {
    test.use({ viewport: COMPUTER });
    const handle = (page: Page) => page.locator('.ens-handle');
    /** How far the handle's middle is from the left edge of a beat's column in a lane, less half the gap between columns. */
    const handleAt = async (page: Page, lane: number, beat: number): Promise<number> => {
        const box = (await handle(page).boundingBox())!;
        const c = await cell(page, lane, beat);
        return Math.abs(box.x + box.width / 2 - c.x);
    };

    test('a part that repeats is played until the piece ends, or a number of times; the piece ends when its parts have, or where a teacher says', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Drum').click();
        const times = field(page, 'How many times');
        await expect(times.locator('option')).toHaveText(['Until the end', '2 times', '3 times', '4 times', '5 times', '6 times', '7 times', '8 times']);
        await times.selectOption({ label: '3 times' });
        await expect(said(page)).toHaveText('"Drum" is played 3 times.');
        expect((await piece(page))!.parts[0].entry).toEqual({ at: 0, whenShorter: 'ostinato', times: 3 });
        // Three times four beats: the piece is twelve beats now, since a set number of times is a length of its own.
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 12');
        await expect(kindOf(page)).toHaveText('Rhythm, 4 beats. Repeats: played 3 times, from bar 1, beat 1 to bar 3, beat 4 (12 beats).');
        await step(page, 12);
        await expect(page.locator('#ens-now li')).toHaveText(['Drum: a sound, held 2 beats (beat 2 of 2)', 'Tune: has finished', 'Bells: has finished', 'Fruit: has finished']);
        await expectAligned(page, 4, 12, 11);
        // A part that plays once has no number of times to choose.
        await headOf(page, 'Bells').click();
        await expect(inspector(page).getByLabel('How many times')).toHaveCount(0);
        await headOf(page, 'Drum').click();
        await times.selectOption({ label: 'Until the end' });
        await expect(said(page)).toHaveText('"Drum" repeats until the piece ends.');
        expect((await piece(page))!.parts[0].entry).toEqual({ at: 0, whenShorter: 'ostinato' });
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');

        // The piece's ending: when its parts have finished, or after a later bar. An earlier one is not offered: nothing is cut off.
        await openPiece(page);
        const ends = endsList(page);
        expect(await ends.locator('option').allTextContents()).toEqual(['When its parts have finished', ...Array.from({ length: 16 }, (_, i) => `After bar ${i + 3}`)]);
        await ends.selectOption({ label: 'After bar 3' });
        await expect(said(page)).toHaveText('The piece is 12 beats long.');
        expect((await piece(page))!.ends).toBe(12);
        await expect(kindOf(page)).toHaveText('Rhythm, 4 beats. Repeats until the piece ends: played 3 times, from bar 1, beat 1 to bar 3, beat 4 (12 beats).');
        // An ending that was said moves out, and says so, where a part brought in later would not have finished by it.
        await headOf(page, 'Bells').click();
        await type(page, 'bar', '4');
        await expect(told(page)).toHaveText('The piece now ends after bar 4, so that every part has finished.');
        await expect(told(page)).not.toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        expect((await piece(page))!.ends).toBe(16);
        await expect(ends.locator('option:checked')).toHaveText('After bar 4');
        await ends.selectOption({ label: 'When its parts have finished' });
        await expect(said(page)).toHaveText('The piece ends when its parts have finished: it is 16 beats long.');
        expect((await piece(page))!.ends).toBeUndefined();
    });

    test('in a piece with no bars a part comes in on a beat, typed in one box; a beat that is not whole is refused beside it', async ({ page }) => {
        const CLAVES = cardBoard('claves.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'claves' });
        const SHAKER = cardBoard('shaker.json', 'syllables', [['ta'], ['ta']], { title: 'My Syllable board', instrument: 'shaker' });
        await open(page);
        await bring(page, CLAVES, SHAKER);
        await expect(heads(page)).toHaveCount(2);
        expect((await piece(page))!.time).toBe(null);
        await headOf(page, 'shaker').click();
        // One box, in beats: there is no bar to say.
        await expect(inspector(page).getByLabel('bar', { exact: true })).toHaveCount(0);
        await expect(field(page, 'Comes in on beat')).toHaveValue('1');
        await type(page, 'Comes in on beat', '3');
        await expect(said(page)).toHaveText('"shaker" comes in on beat 3.');
        expect((await piece(page))!.parts[1].entry.at).toBe(2);
        await expect(kindOf(page)).toContainText('Played once, from beat 3 to beat 4.');
        // Its wait is counted in the piece's beats, and the handle says the beat too.
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'beat 3');
        // Part of a beat is refused where it was typed, and the box is put back.
        await type(page, 'Comes in on beat', '2.5');
        await expect(told(page)).toHaveText('A part comes in on a whole beat, from beat 1.');
        await expect(field(page, 'Comes in on beat')).toHaveValue('3');
        expect((await piece(page))!.parts[1].entry.at).toBe(2);
    });

    test('the part chosen has a handle where it comes in: slid along its lane or moved with the arrow keys, it brings the part in earlier or later, a beat at a time', async ({ page }) => {
        await open(page);
        await example(page);
        await expect(handle(page)).toBeHidden();
        await headOf(page, 'Bells').click();
        await expect(handle(page)).toBeVisible();
        // On the bells' lane, as high as it, at the left edge of the beat they come in on.
        const lane = await cell(page, 2, 4);
        const box = (await handle(page).boundingBox())!;
        expect(Math.abs(box.y - lane.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.height - lane.height)).toBeLessThanOrEqual(1);
        expect(await handleAt(page, 2, 4)).toBeLessThan(8);
        await expect(handle(page)).toHaveAttribute('role', 'slider');
        await expect(handle(page)).toHaveAccessibleName('When "Bells" comes in');
        await expect(handle(page)).toHaveAttribute('aria-valuenow', '5');
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'bar 2, beat 1');
        // With the keyboard: a beat earlier, a beat later, and Home for the first beat. The focus stays on the handle.
        await handle(page).focus();
        await page.keyboard.press('ArrowLeft');
        await expect(said(page)).toHaveText('"Bells" comes in on bar 1, beat 4.');
        await expect(handle(page)).toBeFocused();
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'bar 1, beat 4');
        expect(await handleAt(page, 2, 3)).toBeLessThan(8);
        await expect(field(page, 'bar')).toHaveValue('1');
        await expect(field(page, 'beat')).toHaveValue('4');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await expect(said(page)).toHaveText('"Bells" comes in on bar 2, beat 2.');
        await page.keyboard.press('Home');
        await expect(said(page)).toHaveText('"Bells" comes in on the first beat.');
        await page.keyboard.press('ArrowLeft');
        await expect(said(page)).toHaveText('"Bells" comes in on the first beat already.');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        // Slid with the pointer to the seventh beat: while it is held nothing has changed, and where it would come in is
        // said beside it; let go, the bells come in there, as one step.
        const from = (await handle(page).boundingBox())!;
        const seventh = await cell(page, 2, 6);
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(seventh.x + 6, from.y + from.height / 2, { steps: 6 });
        await expect(page.locator('.ens-handle-says')).toHaveText('bar 2, beat 3');
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'bar 2, beat 3');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await page.mouse.up();
        await expect(said(page)).toHaveText('"Bells" comes in on bar 2, beat 3.');
        expect((await piece(page))!.parts[2].entry.at).toBe(6);
        await expect(page.locator('.ens-handle-says')).toBeHidden();
        expect(await handleAt(page, 2, 6)).toBeLessThan(8);
        // The bells' four beats now end after beat ten, so the piece has gone on to the end of bar three.
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 12');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        // Picked up and put down where it was: no step, and nothing is said to have been done.
        const steps = async () => page.getByRole('button', { name: 'Redo' }).isEnabled();
        const again = (await handle(page).boundingBox())!;
        const saidBefore = await said(page).textContent();
        await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
        await page.mouse.down();
        await page.mouse.move(again.x + again.width / 2 + 3, again.y + again.height / 2);
        await page.mouse.up();
        expect(await steps()).toBe(true);
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        expect(await said(page).textContent()).toBe(saidBefore);
        // Taken from the hand by the browser part-way (a gesture of its own, a call coming in): nothing is changed, and
        // the handle is back where the part comes in.
        await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
        await page.mouse.down();
        await page.mouse.move((await cell(page, 2, 6)).x + 6, again.y + again.height / 2, { steps: 4 });
        await expect(page.locator('.ens-handle-says')).toHaveText('bar 2, beat 3');
        await handle(page).evaluate((h) => h.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })));
        await expect(page.locator('.ens-handle-says')).toBeHidden();
        await page.mouse.up();
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        expect(await handleAt(page, 2, 0)).toBeLessThan(8);
        expect(await steps()).toBe(true);
        // Alt and an arrow are the lane's keys, on its head: on the handle they move nothing.
        await handle(page).focus();
        await page.keyboard.press('Alt+ArrowRight');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        // Slid to the very end of the piece: the bells come in after everything else has finished, in a bar of their own.
        const last = await cell(page, 2, 7);
        await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
        await page.mouse.down();
        await page.mouse.move(last.x + last.width - 2, again.y + again.height / 2, { steps: 6 });
        await expect(page.locator('.ens-handle-says')).toHaveText('bar 3, beat 1');
        await page.mouse.up();
        await expect(said(page)).toHaveText('"Bells" comes in on bar 3, beat 1.');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 12');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        // A tune written in bars moves a bar at a time.
        await headOf(page, 'Tune').click();
        await handle(page).focus();
        await page.keyboard.press('ArrowRight');
        await expect(said(page)).toHaveText('"Tune" comes in on bar 2, beat 1.');
        expect((await piece(page))!.parts[1].entry.at).toBe(4);
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'bar 2, beat 1');
        // Its lane's settings put away, the handle goes with them.
        await page.keyboard.press('Escape');
        await expect(handle(page)).toBeHidden();
    });

    for (const [width, height, beats, text] of [[1280, 800, 8, 16], [375, 667, 8, 16], [390, 844, 16, 16], [320, 568, 8, 16], [390, 844, 8, 24], [320, 568, 8, 24]] as const) {
        test(`while a handle is slid, where its part would come in is said beside it in full on every beat: at its left, where the lanes' window ends before the words would (${width} x ${height}, a piece of ${beats} beats${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            const says = page.locator('.ens-handle-says');
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            if (beats === 8) {
                await example(page);
                await headOf(page, 'Bells').click();
            } else {
                // Longer than the lanes' window, and scrolled to its end.
                await bring(page, cardBoard('long.json', 'syllables', Array.from({ length: beats }, () => ['ta'] as const)), TWO_NOTES);
                await expect(heads(page)).toHaveCount(2);
                await heads(page).nth(1).locator('.ens-head-pick').click();
                await type(page, 'Comes in on beat', '14');
                await page.locator('.ens-scroll').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
            }
            await handle(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
            await settled(page);
            const lanes = (await page.locator('.ens-scroll').boundingBox())!, from = (await handle(page).boundingBox())!, y = from.y + from.height / 2;
            const whole = async (when: string) => {
                const box = (await says.boundingBox())!, grip = (await page.locator('.ens-handle-grip').boundingBox())!;
                expect(box.x, `${when}: its left`).toBeGreaterThanOrEqual(lanes.x);
                expect(box.x + box.width, `${when}: its right`).toBeLessThanOrEqual(lanes.x + lanes.width);
                expect(await inSight(says), `${when}: with nothing over it`).toBe(100);
                // Next to the grip and not over it, at its right where there is the room. (On a small phone, or in larger text, a beat in
                // the middle of the lanes has not the room at either side: no more of the grip is under them than has to be.)
                const left = grip.x - lanes.x, right = lanes.x + lanes.width - grip.x - grip.width, from = Math.max(box.x - grip.x - grip.width, grip.x - box.x - box.width);
                expect(from, `${when}: how far from the grip`).toBeLessThanOrEqual(30);
                expect(-from, `${when}: how far over the grip`).toBeLessThanOrEqual(Math.max(0, box.width + 2 - Math.max(left, right)));
                if (right >= box.width + 8) expect(box.x, `${when}: at its right, where there is the room`).toBeGreaterThanOrEqual(grip.x + grip.width);
            };
            await page.mouse.move(from.x + from.width / 2, y);
            await page.mouse.down();
            await expect(says).toHaveText(beats === 8 ? 'bar 2, beat 1' : 'beat 14');
            await whole('as it is taken hold of');
            // To each beat that is in the window, and to the piece's end.
            let looked = 0;
            for (let beat = 0; beat <= beats; beat++) {
                const at = await cell(page, beats === 8 ? 2 : 1, Math.min(beat, beats - 1)), x = at.x + (beat === beats ? at.width : 0);
                if (x < lanes.x || x >= lanes.x + lanes.width) continue;
                await page.mouse.move(x, y);
                const words = beats === 8 ? `bar ${Math.floor(beat / 4) + 1}, beat ${(beat % 4) + 1}` : `beat ${beat + 1}`;
                await expect(says).toHaveText(words);
                await whole(`"${words}"`);
                looked++;
            }
            await page.mouse.up();
            expect(looked, 'beats that are in the window').toBeGreaterThanOrEqual(5);
        });
    }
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
        await expect(barsOf(page, 'Tune')).toHaveText('Beats4');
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
        await page.locator('#ens input[type=file][multiple]').setInputFiles([
            { name: DRUM.name, mimeType: 'application/json', buffer: Buffer.from(DRUM.text) },
            { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Remember the claves on Tuesday.') },
            { name: BELLS.name, mimeType: 'application/json', buffer: Buffer.from(BELLS.text) },
        ]);
        await expect(heads(page)).toHaveCount(3);
        expect(await names(page)).toEqual(['Tune', 'Year 3 claves', 'Bells']);
        await expect(told(page)).toHaveText('"notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        await expect(said(page)).toHaveText('"Year 3 claves" is added. "Bells" is added. "notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        // It stands while the piece is stepped through and played: were it to go as Next was pressed, what is under it
        // would move, and the second of two quick presses would land on something else. The next change takes it away.
        const next = (await nextBeat(page).boundingBox())!;
        await nextBeat(page).click();
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await playButton(page).click();
        await expect(told(page)).toBeVisible();
        expect(await nextBeat(page).boundingBox(), 'and Next is where it was').toEqual(next);
        await page.getByLabel('Tempo').fill('90');
        await page.getByLabel('Tempo').press('Enter');
        await expect(told(page)).toHaveCount(0);
    });

    test('on the empty page, a file that is not a board is told where the page is, and there is still no piece', async ({ page }) => {
        await open(page);
        await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a board.') }]);
        await expect(told(page)).toHaveText('"notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-start'))).toBe(true);
        expect(await piece(page)).toBe(null);
        await expect(page.getByRole('button', { name: 'Example: see a song for several groups' })).toBeVisible();
    });

    // What reads a saved board is a script of its own (page.ts, `boardReader`).
    const READER = '**/assets/read-board-*.js';
    test('what reads a saved board is there once the page stands: a board is added on a page left open after the connection has gone', async ({ page, context }) => {
        const asked: string[] = [];
        page.on('request', (request) => { if (/\/assets\/read-board-/.test(request.url())) asked.push(request.url()); });
        await open(page);
        await expect.poll(() => asked.length, 'fetched with nothing pressed').toBe(1);
        await page.waitForLoadState('networkidle');
        await context.setOffline(true);
        await bring(page, BELLS);
        await expect(heads(page)).toHaveCount(1);
        await expect(said(page)).toHaveText('"Bells" is added.');
    });

    test('where it cannot be fetched, that is said once for all the boards given, with what to do, and the piece is as it was; loaded again, the page adds them', async ({ page }) => {
        await page.route(READER, (route) => route.abort());
        await open(page);
        await example(page);
        const before = await piece(page);
        await bring(page, BELLS);
        await expect(told(page)).toHaveText('"My Pitch board.json" was not added: a part of this page could not be fetched. Check the connection, load the page again, and add it then.');
        await expect(told(page)).toHaveClass(/refused/);
        await bring(page, BELLS, DRUM);
        await expect(told(page)).toHaveText('2 boards were not added: a part of this page could not be fetched. Check the connection, load the page again, and add them then.');
        expect(await piece(page)).toEqual(before);
        await page.unroute(READER);
        await open(page, true);
        expect(await piece(page), 'kept').toEqual(before);
        await bring(page, BELLS, DRUM);
        await expect(heads(page)).toHaveCount(6);
        await expect(told(page)).toHaveCount(0);
    });

    test('where it is asked for and never comes, the page waits a quarter of a minute, once for all the boards given, and does what was asked of it after them', async ({ page }) => {
        // That wait is a moment here, and each time it is begun is counted.
        await page.addInitScript(() => {
            const real = window.setTimeout.bind(window);
            (window as any).__waits = 0;
            window.setTimeout = ((what: TimerHandler, ms?: number, ...rest: unknown[]) => {
                if (ms === 15_000) (window as any).__waits++;
                return real(what, ms === 15_000 ? 400 : ms, ...rest);
            }) as typeof window.setTimeout;
        });
        await page.route(READER, () => { /* no answer */ });
        await open(page);
        await page.evaluate(() => { (window as any).__waits = 0; });
        await bring(page, BELLS, DRUM, TUNE);
        // A saved piece needs none of it, and is opened as soon as it is its turn.
        await page.locator('#ens input[type=file]:not([multiple])').setInputFiles([{ name: 'nothing.json', mimeType: 'application/json', buffer: Buffer.from('{}') }]);
        await api(page, 'brought');
        expect(await page.evaluate(() => (window as any).__waits), 'waited for once').toBe(1);
        await expect(told(page)).toContainText('"nothing.json" was not opened.');
        expect(await piece(page)).toBe(null);
    });

    test('the page takes eight parts, and says so at the ninth; a piece undone to nothing can be done again', async ({ page }) => {
        await open(page);
        // How many of the files given are read is counted: one that the piece has no room for is left unread.
        await page.evaluate(() => {
            const read = File.prototype.arrayBuffer;
            (window as any).__filesRead = 0;
            File.prototype.arrayBuffer = function (this: File) { (window as any).__filesRead++; return read.call(this); };
        });
        await bring(page, ...Array.from({ length: 9 }, () => BELLS));
        await expect(heads(page)).toHaveCount(8);
        await expect(told(page)).toHaveText('"My Pitch board.json" was not added: this page takes up to 8 parts in a piece.');
        expect(await page.evaluate(() => (window as any).__filesRead)).toBe(8);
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
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Make a copy' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeEnabled();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        const undo = page.getByRole('button', { name: 'Undo' });
        for (let i = 0; i < 8; i++) await undo.click();
        await expect(heads(page)).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 2, name: 'Start a piece' })).toBeVisible();
        await expect(undo).toBeDisabled();
        // Redo is all there is to do with a piece that is not there: nothing that is for a piece is offered.
        await expect(page.getByRole('button', { name: 'Redo' })).toBeVisible();
        await expect(pieceMore(page)).toBeHidden();
        await expect(page.locator('#ens-piece-settings')).toBeHidden();
        await expect(page.locator('.ens-tools').getByRole('button', { name: 'Add a board' })).toBeHidden();
        await page.getByRole('button', { name: 'Redo' }).click();
        await expect(heads(page)).toHaveCount(1);
        await expect(pieceMore(page)).toBeVisible();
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
        // What a rehearsal changes is all in the window: where it comes in, what it does at its end, what is heard, how loud.
        for (const name of ['bar', 'beat', 'Repeat: when its music ends', 'Listen to', 'How loud']) await expect(field(page, name)).toBeInViewport({ ratio: 1 });
        // What the sheet covers can be scrolled up clear of it: the tempo, under the lanes, is reached with the sheet open.
        const tempoBox = page.getByLabel('Tempo');
        const clearOfSheet = async (control: Locator) => {
            const box = (await control.boundingBox())!;
            expect(box.y + box.height).toBeLessThanOrEqual((await sheet.boundingBox())!.y);
            expect(box.y).toBeGreaterThanOrEqual(0);
        };
        await page.evaluate(() => {
            const tempo = document.querySelector('[data-key="tempo"]')!.getBoundingClientRect(), over = document.querySelector('.ens-inspector')!.getBoundingClientRect();
            window.scrollBy(0, tempo.bottom - over.top + 8);
        });
        await clearOfSheet(tempoBox);
        // And so is the last of the piece's settings, with the page scrolled as far as it goes.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await clearOfSheet(page.getByRole('button', { name: 'Larger: less of the piece in the window' }));
        await page.evaluate(() => window.scrollTo(0, 0));
        // Changed from the sheet, as on a computer: the fruit rest to the end, then come in on beat three, and each is said.
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Play once, then show rests' });
        await expect(said(page)).toHaveText('"Fruit": play once, then show rests.');
        await type(page, 'beat', '3');
        await expect(said(page)).toHaveText('"Fruit" comes in on bar 1, beat 3.');
        expect((await piece(page))!.parts[3].entry).toEqual({ at: 2, whenShorter: 'silent' });
        await expect(sheet).toBeVisible();
        // Its name, how it is shown and what plays it open in the sheet, which is still no taller than it may be and
        // scrolls within itself.
        await openMore(page);
        expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(PHONE.height * 0.64 + 1);
        await field(page, 'Name').scrollIntoViewIfNeeded();
        // A step that is refused is told in the sheet, where the control is.
        await field(page, 'Name').fill('Tune');
        await field(page, 'Name').press('Enter');
        await expect(told(page)).toHaveText('Another part is called "Tune". Each part needs a name of its own.');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await told(page).scrollIntoViewIfNeeded();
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
                // And none is off the side of the window, or of a sheet that scrolls: it can be reached without hunting for it.
                expect(box.x, what).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width, what).toBeLessThanOrEqual(viewport.width + 0.5);
                expect(await accessibleName(el), what).not.toBe('');
            }
        };
        await sized('the empty page');
        await example(page);
        await sized('the example');
        await headOf(page, 'Bells').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await sized('a part chosen, its menu open');
        // Every setting of a part that repeats, with that part heard alone (which adds the way back to every part).
        await page.keyboard.press('Escape');
        await headOf(page, 'Drum').click();
        await openMore(page);
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await expect(page.getByRole('button', { name: 'All: hear all the parts' })).toBeVisible();
        await sized('every setting of a part, and one part heard alone');
        // The handle that slides a part along its lane is as wide as a finger and as high as its lane.
        const handle = (await page.locator('.ens-handle').boundingBox())!;
        expect(handle.width).toBeGreaterThanOrEqual(44);
        expect(handle.height).toBeGreaterThanOrEqual(44);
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
        await openMore(page);
        await field(page, 'Name').focus();
        await retype(page, 'Chimes');
        await page.keyboard.press('Tab');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chimes', 'Fruit']);
        await expect(field(page, 'Sound')).toBeFocused();
        // Where it comes in: the beat of its bar, then on to what it does when its music ends.
        await field(page, 'beat').focus();
        await retype(page, '3');
        await page.keyboard.press('Tab');
        expect((await piece(page))!.parts[2].entry.at).toBe(6);
        await expect(field(page, 'Repeat: when its music ends')).toBeFocused();
        // Backwards: from the bar to the button before it.
        await field(page, 'bar').focus();
        await retype(page, '1');
        await page.keyboard.press('Shift+Tab');
        expect((await piece(page))!.parts[2].entry.at).toBe(2);
        await expect(inspector(page).getByRole('button', { name: 'Close the settings of Chimes' })).toBeFocused();
        // A box that was not changed tabs on as any does.
        await field(page, 'bar').focus();
        await page.keyboard.press('Tab');
        await expect(field(page, 'beat')).toBeFocused();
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
        await openMore(page);
        await field(page, 'Name').focus();
        await retype(page, 'Chimes');
        await pressAt(page, headOf(page, 'Tune'));
        await expect(heading).toHaveText('Tune');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chimes', 'Fruit']);
        // Typed in the beat it comes in on, then a press on Close: the beat is taken and the settings are put away.
        await headOf(page, 'Chimes').click();
        await field(page, 'beat').focus();
        await retype(page, '3');
        await pressAt(page, inspector(page).getByRole('button', { name: 'Close the settings of Chimes' }));
        await expect(inspector(page)).toBeHidden();
        expect((await piece(page))!.parts[2].entry.at).toBe(6);
        // Typed in the name, then a press on the lanes' drawing: the name is taken and the lane pressed is chosen.
        await headOf(page, 'Chimes').click();
        await field(page, 'Name').focus();
        await retype(page, 'Bells');
        // (The tune's lane: with a part's name, look and sound open, the settings stand over the lowest lane of four.)
        const tune = await cell(page, 1, 2);
        await page.mouse.click(tune.x + tune.width / 2, tune.top + tune.height / 2);
        await expect(heading).toHaveText('Tune');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        // With the menu open, a press on another head puts the menu away and opens that lane's settings; on Close, closes.
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        await pressAt(page, headOf(page, 'Drum'));
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(heading).toHaveText('Drum');
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await pressAt(page, inspector(page).getByRole('button', { name: 'Close the settings of Drum' }));
        await expect(inspector(page)).toBeHidden();
    });

    for (const [by, width, height] of [['the mouse', 1366, 768], ['a finger', 1024, 768]] as const) {
        test(`one press does what it is on with a line told over the lanes, or in a part's settings: the line stays until the press is over (${by})`, async ({ browser }) => {
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: by === 'a finger', acceptDownloads: true });
            const page = await context.newPage();
            const press = async (target: Locator) => {
                const b = (await target.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
                if (by === 'a finger') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
            };
            /** Save, which tells what the file is called and pushes the lanes down; then type a tempo, and press at once. */
            const typedAfterSave = async (bpm: string, target: Locator) => {
                await captureDownload(page, () => saveButton(page).click());
                await expect(told(page)).toContainText('Saved in this device\'s downloads as');
                await page.getByLabel('Tempo', { exact: true }).focus();
                await retype(page, bpm);
                await press(target);
            };
            await open(page);
            await example(page);
            await typedAfterSave('100', playButton(page));
            await expect(playButton(page), 'Play').toHaveText('Pause');
            expect((await piece(page))!.tempo).toBe(100);
            await expect(told(page), 'what was told is put away once the press is over').toHaveCount(0);
            await playButton(page).click();
            await typedAfterSave('101', headOf(page, 'Tune'));
            await expect(inspector(page).getByRole('heading', { level: 2 }), 'a lane\'s head').toHaveText('Tune');
            expect((await piece(page))!.tempo).toBe(101);
            await page.keyboard.press('Escape');
            // A tempo that cannot be taken: the press is still what it is on, and why is told once it is over.
            await page.getByLabel('Tempo', { exact: true }).focus();
            await retype(page, '9999');
            await press(headOf(page, 'Drum'));
            await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Drum');
            expect((await piece(page))!.tempo).toBe(101);
            await expect(told(page)).toHaveText(NO_SUCH_TEMPO);
            await expect(told(page)).toBeInViewport({ ratio: 1 });
            // Told in a part's settings it is at their foot, and they stand on the window's: all that is over it goes down as it goes.
            const beat = inspector(page).getByLabel('beat', { exact: true }), settings = inspector(page).getByRole('button', { name: 'Settings: name, look and sound' });
            await beat.focus();
            await retype(page, '9');
            await page.keyboard.press('Tab');
            await expect(told(page)).toHaveText('A bar of this piece has 4 beats.');
            await beat.focus();
            await retype(page, '2');
            await press(settings);
            await expect(settings, 'a part\'s Settings').toHaveAttribute('aria-expanded', 'true');
            expect((await piece(page))!.parts[0].entry.at).toBe(1);
            await expect(told(page)).toHaveCount(0);
            await context.close();
        });
    }

    for (const [width, height] of [[1366, 768], [390, 844], [390, 664]] as const) {
        test(`why what was typed is refused is told, whatever the press that took it does as well (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            const settings = inspector(page).getByRole('button', { name: 'Settings: name, look and sound' }), whole = (await piece(page))!;
            /** Type a tempo there is not, and press at once: what the press does is done, and why is told, first, with what else there is to tell. */
            const typed = async (what: string, target: Locator, done: () => Promise<void>, also = '') => {
                await tempoBox(page).focus();
                await retype(page, '999');
                await pressAt(page, target);
                await done();
                await expect(told(page), what).toHaveText(`${NO_SUCH_TEMPO}${also}`);
                await expect(told(page), `${what}: told in sight`).toBeInViewport({ ratio: 1 });
                expect(await inSight(told(page)), `${what}: with nothing over it`).toBeGreaterThanOrEqual(80);
                await expect(tempoBox(page)).toHaveValue('80');
                // Seen, it is over with the next thing done.
                await headOf(page, 'Fruit').click();
                await expect(told(page), what).toHaveCount(0);
                await page.keyboard.press('Escape');
                await expect(inspector(page)).toBeHidden();
            };
            // (The bells' head: with the tempo's box in sight on a phone, the first lanes are over the window's top.)
            await typed('a lane\'s head', headOf(page, 'Bells'), () => expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells'));
            await typed('the piece\'s Settings', pieceMore(page), () => expect(endsList(page)).toBeVisible());
            await pieceMore(page).click();
            // And with a part's settings open, whose lane is brought back into sight: it is told clear of them, and not under them.
            await headOf(page, 'Bells').click();
            await typed('the piece\'s Settings, with a part\'s open', pieceMore(page), () => expect(endsList(page)).toBeVisible());
            await pieceMore(page).click();
            await headOf(page, 'Tune').click();
            await typed('a part\'s Settings', settings, () => expect(settings).toHaveAttribute('aria-expanded', 'true'));
            await headOf(page, 'Tune').click();
            await settings.click();
            await field(page, 'Listen to').selectOption({ label: 'This part alone' });
            await page.keyboard.press('Escape');
            const all = page.getByRole('button', { name: 'All: hear all the parts' });
            await typed('All', all, () => expect(all).toBeHidden());
            // A step of the piece, which tells something of its own; and one taken back. On a phone they are not in the
            // window with the tempo's box.
            if (width < 700) return;
            await typed('Try', page.getByRole('button', { name: 'Try "Bells" in G' }), async () => expect((await piece(page))!.parts[2]).not.toEqual(whole.parts[2]), ' "Bells" is now in G here (made in C). Its own music is not changed, and Undo puts it back.');
            await typed('Undo', page.getByRole('button', { name: 'Undo' }), async () => expect(await piece(page)).toEqual(whole));
            await captureDownload(page, async () => { await tempoBox(page).focus(); await retype(page, '999'); await pressAt(page, saveButton(page)); });
            await expect(told(page), 'Save').toHaveText(new RegExp(`^${NO_SUCH_TEMPO.replace(/[.]/g, '\\.')} Saved in this device's downloads as `));
            // Refused in the settings of a part that the press puts away, it is told by the toolbar.
            await headOf(page, 'Bells').click();
            await field(page, 'beat').focus();
            await retype(page, '9');
            await pressAt(page, headOf(page, 'Tune'));
            await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Tune');
            await expect(told(page)).toHaveText('A bar of this piece has 4 beats.');
            await expect(told(page)).toBeInViewport({ ratio: 1 });
            await expect(told(page)).toHaveClass(/\brefused\b/);
            // What else changed with what was typed is told the same way; but not where the press has taken it back.
            await pieceMore(page).click();
            await endsList(page).selectOption({ label: 'After bar 3' });
            for (const [what, target] of [['a lane\'s head', headOf(page, 'Drum')], ['Undo', page.getByRole('button', { name: 'Undo' })]] as const) {
                await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Tune');
                await field(page, 'bar').focus();
                await retype(page, '3');
                await pressAt(page, target);
                if (what === 'Undo') {
                    await expect(field(page, 'bar')).toHaveValue('1');
                    await settled(page);
                    await expect(told(page), what).toHaveCount(0);
                } else {
                    await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Drum');
                    await expect(told(page), what).toHaveText('The piece now ends after bar 4, so that every part has finished.');
                    await expect(told(page)).not.toHaveClass(/\brefused\b/);
                    await page.getByRole('button', { name: 'Undo' }).click();
                    await headOf(page, 'Tune').click();
                }
            }
        });
    }

    for (const how of ['mouseup', 'keydown', 'contextmenu', 'pointercancel', 'dragend'] as const) {
        test(`however a press ends, what waited for it is told then, and not before (${how})`, async ({ page }) => {
            await page.setViewportSize({ width: 1366, height: 768 });
            await open(page);
            await example(page);
            const lanes = (await page.locator('.ens-heads').boundingBox())!;
            await tempoBox(page).focus();
            await retype(page, '999');
            // Pressed on the way back, which is a link: held down, and never let go of on it.
            const back = (await page.getByRole('link', { name: 'Back to the start menu' }).boundingBox())!;
            await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2);
            await page.mouse.down();
            await expect(tempoBox(page), 'the change is refused as the press goes down').toHaveValue('80');
            await settled(page);
            await expect(told(page)).toHaveCount(0);
            expect(await page.locator('.ens-heads').boundingBox(), 'and nothing has moved').toEqual(lanes);
            if (how === 'mouseup') { await page.mouse.move(back.x + back.width / 2, 700); await page.mouse.up(); }
            else if (how === 'keydown') await page.keyboard.press('Shift');
            // What the browser sends in place of a release: as its own menu opens, as a pen's touch becomes a scroll, and
            // as something dragged is let go of.
            else await page.evaluate((type) => { document.body.dispatchEvent(new Event(type, { bubbles: true })); }, how);
            await expect(told(page)).toHaveText(NO_SUCH_TEMPO);
        });
    }

    test('a list opened by the mouse does not hold up what is told: the browser never says that its press has ended', async ({ page }) => {
        await open(page);
        await example(page);
        await everyOtherRepeats(page);
        await field(page, 'Repeat: when its music ends').dispatchEvent('mousedown', { button: 0 });
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toContainText(WHERE_IT_ENDS);
        await expect(told(page)).toBeInViewport({ ratio: 1 });
    });

    test('a press whose end the browser tells nobody of is over once the pointer is moved with nothing held down: what waited for it is told then', async ({ page }) => {
        await open(page);
        await example(page);
        await tempoBox(page).focus();
        await retype(page, '999');
        const beat = (await beatLabel(page).boundingBox())!, x = beat.x + beat.width / 2, y = beat.y + beat.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await expect(tempoBox(page), 'the change is refused as the press goes down').toHaveValue('80');
        // Let go of where the page does not hear of it.
        await page.evaluate(() => { for (const type of ['pointerup', 'mouseup', 'click']) window.addEventListener(type, (e) => e.stopImmediatePropagation(), { capture: true, once: true }); });
        await page.mouse.up();
        await settled(page);
        await expect(told(page)).toHaveCount(0);
        await page.mouse.move(x + 1, y);
        await expect(told(page)).toHaveText(NO_SUCH_TEMPO);
    });

    for (const [by, width, height] of [['the mouse', 1280, 800], ['a finger', 390, 844]] as const) {
        test(`a bar or a beat typed in a part's settings is taken when the next press is on that part's handle: the part comes in there, with its settings open still, and where it is slid to with that press is a step after it (${by}, ${width} x ${height})`, async ({ browser }) => {
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: by === 'a finger' });
            const page = await context.newPage();
            const press = await hand(page, by);
            await open(page);
            await example(page);
            await headOf(page, 'Bells').click();
            const handle = page.locator('.ens-handle'), undo = page.getByRole('button', { name: 'Undo' });
            /** Where the bells come in: in the piece, and as the page shows it. */
            const comeIn = async (bar: number, beat: number, when: string) => {
                await expect(handle, when).toHaveAttribute('aria-valuetext', `bar ${bar}, beat ${beat}`);
                await expect(field(page, 'bar'), when).toHaveValue(String(bar));
                await expect(field(page, 'beat'), when).toHaveValue(String(beat));
                await expect(inspector(page).getByRole('heading', { level: 2 }), when).toHaveText('Bells');
                expect((await piece(page))!.parts[2].entry.at, when).toBe((bar - 1) * 4 + beat - 1);
            };
            /** Type in one of the two boxes, and at once press the handle where it is seen to be: where that is. */
            const typed = async (box: 'bar' | 'beat', value: string) => {
                await field(page, box).focus();
                await retype(page, value);
                await handle.scrollIntoViewIfNeeded();
                const at = (await handle.boundingBox())!, x = at.x + at.width / 2, y = at.y + at.height / 2;
                await press.down(x, y);
                return { at, x, y };
            };
            for (const [box, value, bar, beat] of [['beat', '3', 2, 3], ['bar', '3', 3, 1]] as const) {
                const { at, x, y } = await typed(box, value);
                await settled(page);
                await press.to(x + 1, y);
                expect(Math.abs((await handle.boundingBox())!.x - at.x), `${box} ${value}: how far the handle has gone from under a hand that shakes`).toBeLessThan(1);
                await press.up();
                await comeIn(bar, beat, `${box} ${value}, and a press`);
                await undo.click();
                await comeIn(2, 1, 'and Undo');
            }
            // Pressed by a hand that shakes: the handle is under it until it is let go of. (Bar 1 leaves the piece as long as it was.)
            const shaken = await typed('bar', '1');
            expect(await handle.boundingBox(), 'the handle, as it is pressed').toEqual(shaken.at);
            await press.to(shaken.x + 1, shaken.y);
            expect(await handle.boundingBox(), 'the handle, under a hand that shakes').toEqual(shaken.at);
            await press.up();
            await comeIn(1, 1, 'bar 1, and a press that shakes');
            await undo.click();
            await comeIn(2, 1, 'and Undo');
            // Slid, it goes from where it was seen to be. Undo is a step at a time: where it was typed, then where it was before.
            const column = (await cell(page, 2, 5)).x - (await cell(page, 2, 4)).x, slid = await typed('bar', '1');
            await press.to(slid.x + column, slid.y);
            await expect(page.locator('.ens-handle-says')).toHaveText('bar 2, beat 2');
            await press.up();
            await comeIn(2, 2, 'bar 1, and a slide of one beat');
            await undo.click();
            await comeIn(1, 1, 'and Undo');
            await undo.click();
            await comeIn(2, 1, 'and Undo again');
            await context.close();
        });
    }

    for (const [by, width, height] of [['a finger', 390, 844], ['a finger', 768, 1024], ['the mouse', 1280, 800]] as const) {
        test(`with something typed that is refused, a press on a part's handle moves nothing until it is over: the same part stays open, and why is told then, where the part has been slid too (${by}, ${width} x ${height})`, async ({ browser }) => {
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: by === 'a finger' });
            const page = await context.newPage();
            const press = await hand(page, by);
            await open(page);
            await example(page);
            const handle = page.locator('.ens-handle'), column = (await cell(page, 2, 4)).x - (await cell(page, 2, 3)).x;
            for (const [box, value, why] of [['tempo', '999', NO_SUCH_TEMPO], ['beat', '9', 'A bar of this piece has 4 beats.']] as const) for (const how of ['held', 'slid'] as const) {
                const when = `${box} ${value}, and the handle ${how}`;
                await headOf(page, 'Bells').click();
                // The tempo is typed while the piece plays, as a class is found to be going too fast.
                if (box === 'tempo') await playButton(page).click();
                await (box === 'tempo' ? tempoBox(page) : field(page, 'beat')).focus();
                await retype(page, value);
                // On a phone, with the handle's top over the window's: the page is not scrolled to show the rest of it.
                if (width < 700) await handle.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top + 20));
                await settled(page);
                const at = (await handle.boundingBox())!, x = at.x + at.width / 2, y = at.y + at.height / 2, lanes = await page.locator('.ens-heads').boundingBox();
                await press.down(x, y);
                await settled(page);
                expect(await page.locator('.ens-heads').boundingBox(), `${when}: the lanes, as it is pressed`).toEqual(lanes);
                if (how === 'slid') { await press.to(x - column, y); await expect(page.locator('.ens-handle-says')).toHaveText('bar 1, beat 4'); }
                expect(await page.locator('.ens-heads').boundingBox(), `${when}: the lanes, before it is let go of`).toEqual(lanes);
                await press.up();
                await settled(page);
                expect(await told(page).allTextContents(), `${when}: why, as soon as it is let go of`).toEqual([why]);
                await expect(told(page), when).toBeInViewport({ ratio: 1 });
                expect(await inSight(told(page)), `${when}: why, with nothing over it`).toBeGreaterThanOrEqual(80);
                expect(await told(page).evaluate((el) => el.closest('.ens-inspector') !== null), `${when}: why, in the part's settings where it was typed there, and by the toolbar where it was typed there`).toBe(box === 'beat');
                await expect(inspector(page).getByRole('heading', { level: 2 }), when).toHaveText('Bells');
                expect((await piece(page))!.parts[2].entry.at, when).toBe(how === 'slid' ? 3 : 4);
                if (how === 'slid') await page.getByRole('button', { name: 'Undo' }).click();
                if (box === 'tempo') await playButton(page).click();
                await page.keyboard.press('Escape');
                await expect(inspector(page)).toBeHidden();
                await expect(told(page)).toHaveCount(0);
            }
            await context.close();
        });
    }

    test('a press made straight after a part\'s name is typed does what it was on, where the name itself moves what is pressed: a long name made short on a phone, and that of the part heard alone on a computer', async ({ page, browser }) => {
        const LONG = 'Year 4 Glockenspiels and Chime bars Autumn';
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
        const phone = await context.newPage();
        await open(phone);
        await bring(phone, cardBoard(`${LONG}.json`, 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' }));
        await expect(heads(phone)).toHaveCount(1);
        await heads(phone).locator('.ens-head-pick').tap();
        for (const [what, target, done] of [
            ['Settings', lookAndSound(phone), () => expect(lookAndSound(phone)).toHaveAttribute('aria-expanded', 'false')],
            ['More', inspector(phone).getByRole('button', { name: 'More: move, copy or remove' }), () => expect(phone.getByRole('menu')).toBeVisible()],
            ['Close', inspector(phone).getByRole('button', { name: /^Close the settings of / }), () => expect(inspector(phone)).toBeHidden()],
        ] as const) {
            await openMore(phone);
            await type(phone, 'Name', LONG);
            await expect(inspector(phone).getByRole('heading', { level: 2 })).toHaveText(LONG);
            await field(phone, 'Name').focus();
            await retype(phone, 'Bells');
            const at = (await target.boundingBox())!;
            await phone.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
            await test.step(what, done);
            expect(await names(phone), what).toEqual(['Bells']);
            // (Were it still where it was, the name would not have moved it, and this would ask nothing.)
            if (what !== 'Close') expect((await target.boundingBox())!.y, `${what}: the shorter name has moved it`).not.toBe(at.y);
        }
        await context.close();

        await open(page);
        await example(page);
        await headOf(page, 'Tune').click();
        await openMore(page);
        for (const what of ['All', 'Larger'] as const) {
            await field(page, 'Listen to').selectOption({ label: 'This part alone' });
            const all = page.getByRole('button', { name: 'All: hear all the parts' }), column = (await zoomOf(page)).column;
            await field(page, 'Name').focus();
            await retype(page, 'Glockenspiels');
            // Pressed by a hand that is not quite still: the mouse moves a little while it is held down.
            const target = what === 'All' ? all : page.getByRole('button', { name: 'Larger: less of the piece in the window' });
            const at = (await target.boundingBox())!, x = at.x + at.width / 2, y = at.y + at.height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 2, y);
            await settled(page);
            expect(await target.boundingBox(), `${what}, while it is held`).toEqual(at);
            await page.mouse.up();
            if (what === 'All') await expect(all, what).toBeHidden(); else await expect.poll(async () => (await zoomOf(page)).column, what).toBeGreaterThan(column);
            if (what === 'Larger') expect(await target.boundingBox(), 'the longer name has moved Larger').not.toEqual(at);
            expect(await names(page), what).toEqual(['Drum', 'Glockenspiels', 'Bells', 'Fruit']);
            await type(page, 'Name', 'Tune');
        }
    });

    test('a button of the toolbar does what there is to do as it is pressed, and not what there was before something was typed: Undo, Redo, Next, Back, and the piece\'s Settings', async ({ page }) => {
        await open(page);
        await example(page);
        // Come back to, the piece has nothing to undo: until a tempo is typed, and Undo is pressed at once.
        await open(page, true);
        await expect(heads(page)).toHaveCount(4);
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' });
        await expect(undo).toHaveAttribute('aria-disabled', 'true');
        await tempoBox(page).focus();
        await retype(page, '100');
        await pressAt(page, undo);
        await expect(said(page)).toHaveText('Undone.');
        await expect(tempoBox(page)).toHaveValue('80');
        expect(await steps(page)).toEqual({ undo: 0, redo: 1 });
        // Now there is something to do again; but not once something else is typed.
        await expect(redo).not.toHaveAttribute('aria-disabled', 'true');
        await tempoBox(page).focus();
        await retype(page, '90');
        await pressAt(page, redo);
        await expect(said(page)).toHaveText('There is nothing to do again.');
        await expect(redo).toHaveAttribute('aria-disabled', 'true');
        expect((await piece(page))!.tempo).toBe(90);
        // On the last beat, until the bells are brought in later, and the piece is longer.
        await step(page, 8);
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await expect(nextBeat(page)).toHaveAttribute('aria-disabled', 'true');
        await headOf(page, 'Bells').click();
        await field(page, 'bar').focus();
        await retype(page, '3');
        await pressAt(page, nextBeat(page));
        await expect(beatLabel(page)).toHaveText('Beat 9 of 12');
        // Brought in at the start, they are over by beat 8, and so is the piece: Back goes from there.
        await field(page, 'bar').focus();
        await retype(page, '1');
        await pressAt(page, page.getByRole('button', { name: 'Back a beat' }));
        await expect(beatLabel(page)).toHaveText('Beat 7 of 8');
        // A saved piece that says where it ends opens the piece's settings as it is opened itself. Where Settings was pressed
        // just before, it was to open them, and they stay open.
        await openPiece(page);
        await endsList(page).selectOption({ label: 'After bar 4' });
        const saved = await captureDownload(page, () => saveButton(page).click());
        await open(page);
        await example(page);
        await expect(endsList(page)).toBeHidden();
        const at = (await pieceMore(page).boundingBox())!;
        await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
        await page.mouse.down();
        await page.locator('#ens input[type=file]:not([multiple])').setInputFiles([{ name: saved.name, mimeType: 'application/json', buffer: saved.buffer }]);
        await api(page, 'brought');
        await page.mouse.up();
        await expect(endsList(page)).toBeVisible();
        await expect(endsList(page).locator('option:checked')).toHaveText('After bar 4');
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
    });

    test('a press on the ruler straight after something typed that makes the piece longer shows the beat that was pressed', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await field(page, 'bar').focus();
        await retype(page, '3');
        const sixth = await cell(page, 0, 5);
        await page.mouse.move(sixth.x + sixth.width / 2, sixth.top - sixth.ruler / 2);
        await page.mouse.down();
        await settled(page);
        await page.mouse.up();
        await expect(beatLabel(page)).toHaveText('Beat 6 of 12');
    });

    test('Undo by the keyboard takes back a change that was typed, with the focus still in its box; while something is being typed the keys are the box\'s own', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await openMore(page);
        // The bar the bells come in on: they are in bar 2, and are brought into bar 1.
        const comes = field(page, 'bar');
        await comes.fill('1');
        await comes.press('Enter');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await expect(comes).toBeFocused();
        await page.keyboard.press('ControlOrMeta+z');
        expect((await piece(page))!.parts[2].entry.at).toBe(4);
        await expect(comes).toHaveValue('2');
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
        await openMore(page);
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
        // The first of the four lanes: its settings are not four heads, the lanes and a toolbar away by Tab. The focus
        // is on their first control, and Tab goes on through them: the rest, the menu, Close, then where the part comes in.
        const first = inspector(page).getByRole('button', { name: 'Edit "Drum" in Rhythm' });
        await expect(first).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(lookAndSound(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(inspector(page).getByRole('button', { name: 'More: move, copy or remove' })).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(field(page, 'bar')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Drum')).toBeFocused();
        // Space, the same; and the head pressed again by the keyboard puts them away with the focus still on it.
        await page.keyboard.press('Space');
        await expect(first).toBeFocused();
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
        const toStart = page.getByRole('button', { name: 'Rewind to the start: before the first beat' });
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
        await expect(page.getByRole('heading', { level: 2, name: 'Start a piece' })).toBeVisible();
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
        const menu = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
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

    test('taking out a part that another part\'s repeat needed keeps the piece its length, and says so beside the toolbar, naming that part', async ({ page }) => {
        await open(page);
        await example(page);
        // The bells repeat from beat five. Without the tune, the fruit's four beats would be all the piece, and the bells
        // would never be heard. The tune can still be taken out: the piece keeps its two bars, as an ending that is said.
        await headOf(page, 'Bells').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        expect((await piece(page))!.parts[2].entry.whenShorter).toBe('ostinato');
        await expect(endsList(page)).toBeHidden();
        await headOf(page, 'Tune').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Fruit']);
        await expect(told(page)).toHaveText('The piece still ends after bar 2, as "Bells" comes in on bar 2, beat 1. You can change that in the piece\'s Settings, under "Ends".');
        await expect(told(page)).not.toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => el.closest('.ens-inspector') === null)).toBe(true);
        expect((await piece(page))!.ends).toBe(8);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        await expect(inspector(page)).toBeHidden();
        // What was told names the piece's Settings, which were put away: it is on the page now, and says where the piece ends.
        await expect(endsList(page)).toBeVisible();
        await expect(endsList(page).locator('option:checked')).toHaveText('After bar 2');
        // Undone, the tune is back and the piece ends when its parts do.
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        expect((await piece(page))!.ends).toBeUndefined();
    });

    test('a change that changes nothing is not a step: nothing is said to have been done, and Undo has nothing more to take', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await openMore(page);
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
        await field(page, 'bar').fill('02');
        await field(page, 'bar').press('Enter');
        await expect(field(page, 'bar')).toHaveValue('2');
        await page.getByLabel('Name of the piece').fill(' Example  piece ');
        await page.getByLabel('Name of the piece').press('Enter');
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Example piece');
        expect(await steps(page)).toEqual(before);
        // One Undo is the example itself.
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Start a piece' })).toBeVisible();
    });
});

test.describe('Ensemble: the timeline in the window', () => {
    test.use({ viewport: COMPUTER });

    test('"Rewind" brings the start of the piece into the window', async ({ page }) => {
        await open(page);
        await example(page);
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await larger.click();
        await larger.click();
        await step(page, 8);
        await settled(page);
        const lanes = (await page.locator('.ens-scroll').boundingBox())!;
        expect((await cell(page, 0, 0)).x, 'scrolled to the last beat, the first is out of the window').toBeLessThan(lanes.x);
        await page.getByRole('button', { name: 'Rewind to the start: before the first beat' }).click();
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
        await type(page, 'bar', '2');
        expect((await piece(page))!.parts[1].entry.at).toBe(4);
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
        await openMore(page);
        await field(page, 'Shown as').selectOption({ label: 'The stave' });
        await type(page, 'bar', '1');
        await type(page, 'beat', '2');
        expect((await piece(page))!.parts[2].entry.at).toBe(1);
        await inspector(page).getByRole('button', { name: 'Close the settings of Bells' }).click();
        await page.getByRole('button', { name: 'Rewind to the start: before the first beat' }).click();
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
            await openMore(page);
            const sheet = (await inspector(page).boundingBox())!;
            for (const name of ['bar', 'beat', 'Repeat: when its music ends', 'Listen to', 'How loud', 'Name', 'Shown as', 'Sound']) {
                const box = (await field(page, name).boundingBox())!;
                expect(box.x + box.width, `${name} at ${width} wide`).toBeLessThanOrEqual(sheet.x + sheet.width);
                // A list or a name is wide enough to read; a bar's or a beat's number, to press.
                expect(box.width, `${name} at ${width} wide`).toBeGreaterThanOrEqual(name === 'bar' || name === 'beat' ? 44 : 120);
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

    // At these widths the toolbar has a line more or less by a few pixels, and what it says of the beat is longest before the first.
    // (With a longer board added to the example, it is longer than it was.)
    test('the lanes stay where they are as Play is pressed, on a beat, and on Rewind, in a window whose toolbar only just fits what it says of the beat; and so do the buttons beside that', async ({ page }) => {
        const places = async () => ({
            lanes: (await page.locator('.ens-timeline').boundingBox())!.y,
            beside: (await page.getByRole('button', { name: 'Larger: less of the piece in the window' }).boundingBox())!,
        });
        for (const [beats, widths, added] of [[8, [894, 898, 901], false], [16, [904, 907, 910], true], [16, [956, 960, 964, 968, 971], false], [48, [956, 964, 971], false]] as const) {
            if (!added) await open(page);
            if (beats === 8) await example(page);
            else await bring(page, cardBoard('long.json', 'syllables', Array.from({ length: beats }, () => ['ta'] as const)));
            const before = `Before beat 1 of ${beats}`;
            await expect(beatLabel(page)).toHaveText(before);
            // The slowest there is, for a count-in that is long enough to be looked at and paused in.
            await tempoBox(page).fill('40');
            await tempoBox(page).press('Enter');
            for (const width of widths) {
                await page.setViewportSize({ width, height: 800 });
                await settled(page);
                const at = await places(), when = `${beats} beats${added ? ', a board added to the example' : ''}, ${width} wide`;
                await playButton(page).click();
                await expect(beatLabel(page)).toContainText('Count-in');
                expect(await places(), `${when}: counted in`).toEqual(at);
                await playButton(page).click();
                await expect(beatLabel(page)).toHaveText(before);
                expect(await places(), `${when}: paused`).toEqual(at);
                await nextBeat(page).click();
                await expect(beatLabel(page)).toHaveText(`Beat 1 of ${beats}`);
                expect(await places(), `${when}: on a beat`).toEqual(at);
                await page.getByRole('button', { name: 'Rewind to the start: before the first beat' }).click();
                await expect(beatLabel(page)).toHaveText(before);
                expect(await places(), `${when}: rewound`).toEqual(at);
            }
        }
        // The room that is kept for the longest is not seen, nor told to a reader: the beat is said once, level with Play's picture.
        await nextBeat(page).click();
        await expect(beatLabel(page)).toMatchAriaSnapshot('- paragraph: Beat 1 of 48');
        const [words, card] = await page.evaluate(() => {
            const text = document.createRange();
            text.selectNodeContents(document.querySelector('#ens-beat')!);
            return [text, document.querySelector('.ens-play .ens-card')!].map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; });
        });
        expect(Math.abs(words - card), 'pixels between their middles').toBeLessThanOrEqual(2);
    });

    // The word on Play is wider than its picture then, and "Pause" is wider than "Play".
    test('in larger text, too, the lanes stay where they are as Play becomes Pause, and so do the buttons beside it (text of 24 pixels)', async ({ page }) => {
        await textOf(page, 24);
        await open(page);
        await example(page);
        await tempoBox(page).fill('40');
        await tempoBox(page).press('Enter');
        const places = async () => [await page.locator('.ens-timeline').boundingBox(), await nextBeat(page).boundingBox()];
        for (const width of [1132, 1135, 1138]) {
            await page.setViewportSize({ width, height: 800 });
            await settled(page);
            const at = await places();
            expect((await playButton(page).boundingBox())!.height, `${width} wide: Play is no higher than the button beside it`).toBe(at[1]!.height);
            for (const [word, when] of [['Pause', 'counted in'], ['Play', 'paused']] as const) {
                await playButton(page).click();
                await expect(playButton(page)).toHaveText(word);
                expect(await places(), `${width} wide: ${when}`).toEqual(at);
            }
        }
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
        await page.locator('#ens input[type=file][multiple]').setInputFiles([
            { name: json.name, mimeType: 'application/json', buffer: json.buffer },
            { name: pkg.name, mimeType: 'application/octet-stream', buffer: pkg.buffer },
        ]);
        await expect(heads(page)).toHaveCount(2);
        expect(await names(page)).toEqual(['Fruit', 'Fruit 2']);
        await expect(said(page)).toHaveText('"Fruit" is added. "Fruit 2" is added.');
        expect((await piece(page))!.parts.map((p) => p.shown)).toEqual([{ as: 'cards', set: 'rhythm' }, { as: 'cards', set: 'rhythm' }]);
        await headOf(page, 'Fruit').click();
        await expect(kindOf(page)).toHaveText('Fruit characters, 3 beats. Played once, from beat 1 to beat 3.');
        await openMore(page);
        await expect(fromFile(page)).toHaveText('From the file "My_Rhythm_board_project.json".');
    });

    test('a tune saved in Notation before its video is made, when Save has no title to call the file by: the part is called "Tune", not by the name the file was given for want of one', async ({ page }) => {
        await page.goto('/resource-creator-notation/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await page.locator('#stave-keys').getByRole('button', { name: /^C\b/ }).first().click();
        await page.locator('#stave-keys').getByRole('button', { name: /^E\b/ }).first().click();
        const saved = await captureDownload(page, () => page.locator('#btn-global-save').click());
        expect(saved.name, 'the name the app gives a file with no title to give it').toBe('see-song_project.json');
        await open(page);
        await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: saved.name, mimeType: 'application/json', buffer: saved.buffer }]);
        await expect(heads(page)).toHaveCount(1);
        expect(await names(page)).toEqual(['Tune']);
        await expect(said(page)).toHaveText('"Tune" is added.');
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

    test('a copy made while a board is still being read takes the last place: the board is told there is no room, and the piece stays at eight', async ({ page }) => {
        const LATE = cardBoard('late.json', 'syllables', [['ta'], ['ta']], { title: 'My Syllable board' });
        await open(page);
        await bring(page, ...Array.from({ length: 7 }, () => BELLS));
        await expect(heads(page)).toHaveCount(7);
        await api(page, 'brought');
        // The next file is held as it is read, as a large one on a slow disk would be, until the test lets it go.
        await page.evaluate(() => {
            const read = File.prototype.arrayBuffer;
            let go: () => void = () => {};
            const held = new Promise<void>((done) => { go = done; });
            (window as any).__letGo = go;
            File.prototype.arrayBuffer = function (this: File) { return held.then(() => read.call(this)); };
        });
        await bring(page, LATE);
        // While it is read, a copy of a part takes the eighth place.
        await heads(page).first().locator('.ens-head-pick').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Make a copy' }).click();
        await expect(heads(page)).toHaveCount(8);
        await page.evaluate(() => (window as any).__letGo());
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(8);
        expect((await piece(page))!.parts).toHaveLength(8);
        await expect(told(page)).toHaveText('"late.json" was not added: this page takes up to 8 parts in a piece.');
        await expect(told(page)).toHaveClass(/refused/);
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

    test('with a piece the device could not keep, the browser is asked to check before the page is left any other way; with none, and after "Leave", it is not', async ({ page }) => {
        await noStorage(page);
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
        // Undone back to nothing, it is Redo's to bring back, and would be lost all the same: the browser is asked, and
        // the page's own question says which way it is.
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await asks(), 'undone to no piece').toBe(true);
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await expect(page.getByRole('dialog').locator('p')).toHaveText('"Example piece" is put away, and this device could not keep it. It is lost when you leave. To keep it, stay, press Redo until it is as you left it, and press Save.');
        await page.getByRole('button', { name: 'Stay here' }).click();
        await page.getByRole('button', { name: 'Redo' }).click();
        // The page's own way out asks in its own words, and "Leave" is not asked twice.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.getByRole('button', { name: 'Leave' }).click();
        await page.waitForURL((url) => url.pathname === '/');
        expect(asked, 'the browser asked once, at the reload, and not again at "Leave"').toEqual(['beforeunload']);
    });

    test('a note that is about hearing the piece is shown, now that the piece is heard: a count-in that is not a whole bar says how it is counted', async ({ page }) => {
        // A drum counted in for two beats, then a tune in four: the piece's count-in is not a whole bar, which the model
        // notes for whoever plays it (test/unit/arrangement.test.ts).
        const drum = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'drum', countIn: 2 });
        await open(page);
        await bring(page, drum, staveBoard('tune.json', RELEASE_TUNE));
        await expect(heads(page)).toHaveCount(2);
        const shown = (await piece(page)) as unknown as { countIn: number; time: number };
        expect([shown.countIn, shown.time]).toEqual([2, 4]);
        await expect(page.locator('.ens-notes li')).toHaveText(['A count-in of 2 beats is counted "3, 4". The piece starts on the next 1.']);
        // A note about what is seen is shown with it: bells in C beside the tune in G.
        await bring(page, BELLS);
        await expect(page.locator('.ens-notes li')).toHaveCount(2);
        await expect(page.locator('.ens-notes li').first()).toContainText('Two keys: "tune" is in G major; "Bells" is in C.');
    });
});

/**
 * What is cut short in the settings open once it is chosen: every choice of every list there is chosen in turn, as a
 * teacher would, and after each every list has to be as wide as it would be with its chosen words alone. Each list is
 * left as it was.
 */
function cutOnceChosen(page: Page): Promise<string[]> {
    return inspector(page).evaluate((settings) => {
        const cut = new Set<string>();
        const lists = () => [...settings.querySelectorAll('select')], named = (key: string) => lists().find((list) => list.dataset.key === key);
        const choose = (key: string, value: string) => { const list = named(key)!; list.value = value; list.dispatchEvent(new Event('change', { bubbles: true })); };
        const read = () => {
            for (const list of lists()) {
                const alone = list.cloneNode(false) as HTMLSelectElement;
                alone.append(list.selectedOptions[0].cloneNode(true));
                Object.assign(alone.style, { position: 'absolute', visibility: 'hidden', width: 'max-content', minWidth: '0' });
                list.parentElement!.append(alone);
                const needs = alone.getBoundingClientRect().width, has = list.getBoundingClientRect().width;
                alone.remove();
                // (To a pixel: a browser rounds a list's own width up.)
                if (needs > has + 1) cut.add(`"${list.selectedOptions[0].text}" needs ${Math.round(needs)} and has ${Math.round(has)}`);
            }
        };
        for (const key of lists().map((list) => list.dataset.key!)) {
            const was = named(key)?.value;
            if (was === undefined) continue;
            for (const value of [...named(key)!.options].map((option) => option.value)) {
                // (A choice may take another off the list: written note cards are not offered beside bells once left.)
                if (![...named(key)!.options].some((option) => option.value === value)) continue;
                choose(key, value);
                read();
            }
            if ([...named(key)!.options].some((option) => option.value === was)) choose(key, was);
        }
        return [...cut];
    });
}

test.describe('Ensemble: the smallest phone', () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test('what is set once for the piece, and a part\'s settings, are inside a window 320 wide: nothing scrolls sideways, and each list shows its choice whole', async ({ page }) => {
        const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        /** How wide a list's chosen words are, and the room the list has for them. */
        const fits = (list: ReturnType<typeof countInList>) => list.evaluate((select: HTMLSelectElement) => {
            const style = getComputedStyle(select);
            const measure = document.createElement('canvas').getContext('2d')!;
            measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            const words = measure.measureText(select.selectedOptions[0].textContent ?? '').width;
            const room = select.clientWidth - parseFloat(style.paddingLeft) - Math.max(parseFloat(style.paddingRight), 28);
            return { words: Math.ceil(words), room: Math.floor(room), said: select.selectedOptions[0].textContent };
        });
        await open(page);
        expect(await sideways(), 'before a piece').toBe(0);
        await example(page);
        expect(await sideways(), 'the example').toBe(0);
        // The count-in, the steady beat and the ending, opened: each list under its name, inside the window, its
        // choice read whole. The ending's longest choice is the one it opens on.
        await openPiece(page);
        expect(await sideways(), 'with the piece\'s settings open').toBe(0);
        for (const list of [countInList(page), steadyList(page), endsList(page)]) {
            const box = (await list.boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(320);
            expect(box.height).toBeGreaterThanOrEqual(44);
            const fit = await fits(list);
            expect(fit.words, `"${fit.said}"`).toBeLessThanOrEqual(fit.room);
        }
        await expect(endsList(page).locator('option:checked')).toHaveText('When its parts have finished');
        // The count-in and the steady beat share a line, as wide as each other; the ending has the line under them.
        const [counted, steadied, ended] = [(await countInList(page).boundingBox())!, (await steadyList(page).boundingBox())!, (await endsList(page).boundingBox())!];
        expect(steadied.y).toBe(counted.y);
        expect(Math.abs(steadied.width - counted.width)).toBeLessThanOrEqual(1);
        expect(ended.y).toBeGreaterThan(counted.y + counted.height);
        expect(ended.x).toBe(counted.x);
        expect(ended.width).toBeGreaterThanOrEqual(counted.width * 2);
        // A part's settings, with its name, look and sound open as well.
        await headOf(page, 'Bells').click();
        await openMore(page);
        expect(await sideways(), 'with a part\'s settings open').toBe(0);
        for (const name of ['Repeat: when its music ends', 'Listen to', 'How loud', 'Shown as', 'Sound']) {
            const fit = await fits(field(page, name));
            expect(fit.words, `"${fit.said}" in "${name}"`).toBeLessThanOrEqual(fit.room);
        }
        // That was the choice each list opens on. Every other one is read whole too, once it is chosen.
        expect(await cutOnceChosen(page)).toEqual([]);
    });
});

test.describe('Ensemble: the lists of a part\'s settings', () => {
    const PIECE = () => [
        cardBoard('drum.json', 'syllables', [['ta'], ['ta-di']]), cardBoard('fruit.json', 'rhythm', [['beet'], ['cherry']]), TWO_NOTES,
        // Low enough to be moved to the bells' key, so its key is a list, on "G major, as it was made".
        staveBoard('Tune.json', tuneOfSteps([[-1, 1], [0, 1], [2, 1], [1, 1]], { tonic: 55 })),
    ];
    for (const [width, height] of [[320, 640], [360, 780], [375, 667], [390, 844], [412, 915], [430, 932], [600, 960], [768, 1024], [820, 1180], [912, 1368], [1024, 768], [1280, 800]] as const) {
        test(`every choice is read whole in its closed list once it is chosen (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await bring(page, ...PIECE());
            await expect(heads(page)).toHaveCount(4);
            for (const [i, name] of (await names(page)).entries()) {
                await headOf(page, name).click();
                if (i === 0) await openMore(page);
                expect(await cutOnceChosen(page), name).toEqual([]);
            }
            await expect(field(page, 'Key').locator('option:checked'), 'the longest of them, and the one a tune has').toHaveText('G major, as it was made');
        });
    }

    test('in text one and a half times as large each has a line of a phone to itself, and every choice is still read whole', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await textOf(page, 24);
        await open(page);
        await bring(page, ...PIECE());
        await expect(heads(page)).toHaveCount(4);
        for (const [i, name] of (await names(page)).entries()) {
            await headOf(page, name).click();
            if (i === 0) await openMore(page);
            expect(await cutOnceChosen(page), name).toEqual([]);
        }
        const feet = await inspector(page).locator('.ens-field').evaluateAll((fields) => fields.map((field) => Math.round(field.getBoundingClientRect().bottom)));
        expect(new Set(feet).size, 'no two of them on one line').toBe(feet.length);
    });

    test('two of them stand on a line of a phone, and only one whose chosen words are too long for half has a line of its own, for as long as they are chosen', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await open(page);
        await bring(page, ...PIECE());
        await headOf(page, 'fruit').click();
        const box = async (name: string) => (await field(page, name).boundingBox())!, when = 'Repeat: when its music ends';
        const beside = async (a: string, b: string) => { const [one, other] = [await box(a), await box(b)]; expect(other.y, `${b} beside ${a}`).toBe(one.y); expect(Math.abs(other.width - one.width)).toBeLessThanOrEqual(1); };
        await beside(when, 'Listen to');
        const half = (await box(when)).width;
        await field(page, when).selectOption({ label: 'Play once, then show rests' });
        expect((await box(when)).width).toBeGreaterThan(half * 1.9);
        await beside('Listen to', 'How loud');
        // Everything a rehearsal changes is in the window still, without the sheet being scrolled.
        for (const name of ['bar', 'beat', when, 'Listen to', 'How loud']) await expect(field(page, name)).toBeInViewport({ ratio: 1 });
        await field(page, when).selectOption({ label: 'Play once' });
        await beside(when, 'Listen to');
        await openMore(page);
        await beside('Name', 'Sound');
    });
});

test.describe('Ensemble: a narrow window, used', () => {
    test.use({ viewport: PHONE });

    test('a rehearsal on a phone: the bells are slid a beat later by their handle, set to repeat three times and listened to without the others, from the sheet; with the sheet put away the choice is still said beside Play, and Play plays it', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const sheet = inspector(page), handle = page.locator('.ens-handle');
        await expect(sheet).toBeVisible();
        // The handle is on the bells' lane, in the window and clear of the sheet, and wide enough for a finger.
        const at = (await handle.boundingBox())!;
        expect(at.width).toBeGreaterThanOrEqual(44);
        expect(at.x).toBeGreaterThanOrEqual(0);
        expect(at.x + at.width).toBeLessThanOrEqual(PHONE.width);
        expect(at.y).toBeGreaterThanOrEqual(0);
        expect(at.y + at.height).toBeLessThanOrEqual((await sheet.boundingBox())!.y + 1);
        // Slid one beat to the right: the bells come in on the second beat of bar two, and their four beats then end
        // after beat nine, so the piece goes on to the end of bar three.
        const column = (await zoomOf(page)).column;
        await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
        await page.mouse.down();
        await page.mouse.move(at.x + at.width / 2 + column, at.y + at.height / 2, { steps: 4 });
        await expect(page.locator('.ens-handle-says')).toHaveText('bar 2, beat 2');
        await page.mouse.up();
        await expect(said(page)).toHaveText('"Bells" comes in on bar 2, beat 2.');
        await expect(field(page, 'bar')).toHaveValue('2');
        await expect(field(page, 'beat')).toHaveValue('2');
        await expect(sheet).toBeVisible();
        // Repeat, three times: twelve beats from beat six, so the piece ends after bar five. Each is said, and is one step.
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(field(page, 'How many times')).toBeVisible();
        await field(page, 'How many times').selectOption({ label: '3 times' });
        expect((await piece(page))!.parts[2].entry).toEqual({ at: 5, whenShorter: 'ostinato', times: 3 });
        await expect(kindOf(page)).toContainText('Repeats: played 3 times, from bar 2, beat 2 to bar 5, beat 1 (12 beats).');
        expect(await steps(page)).toEqual({ undo: 4, redo: 0 });
        // What the sheet changes for a rehearsal is in the window with it open, the new list among them.
        for (const name of ['bar', 'beat', 'Repeat: when its music ends', 'How many times', 'Listen to', 'How loud']) await expect(field(page, name)).toBeInViewport({ ratio: 1 });
        // The others without the bells, for the group that plays the bells: chosen in the sheet.
        await field(page, 'Listen to').selectOption({ label: 'The other parts' });
        await expect(said(page)).toHaveText('Hearing the others, without "Bells".');
        // Each list of the sheet shows its choice whole: none is cut short by the half of the sheet it has. (So does every
        // other choice once it is chosen: "the lists of a part's settings", above.)
        for (const name of ['Repeat: when its music ends', 'How many times', 'Listen to', 'How loud']) {
            const fits = await field(page, name).evaluate((select: HTMLSelectElement) => {
                const style = getComputedStyle(select);
                const measure = document.createElement('canvas').getContext('2d')!;
                measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                const words = measure.measureText(select.selectedOptions[0].textContent ?? '').width;
                // The room for words: the list's width, less its padding and the arrow at its end (some 28 pixels).
                const room = select.clientWidth - parseFloat(style.paddingLeft) - Math.max(parseFloat(style.paddingRight), 28);
                return { words: Math.ceil(words), room: Math.floor(room), said: select.selectedOptions[0].textContent };
            });
            expect(fits.words, `"${fits.said}" in "${name}"`).toBeLessThanOrEqual(fits.room);
        }
        // The bells' head says that they are not heard now, and still has its name and its picture whole on a phone.
        const head = headOf(page, 'Bells');
        expect(await notHeardOn(page)).toEqual(['', '', 'Not heard', '']);
        const headBox = (await head.boundingBox())!;
        for (const inside of [head.locator('.ens-head-tag'), head.locator('.ens-head-name')]) {
            const box = (await inside.boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(headBox.x);
            expect(box.x + box.width).toBeLessThanOrEqual(headBox.x + headBox.width + 1);
            expect(await inside.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'not cut short').toBe(true);
        }
        // The sheet put away: what is heard is still said, beside Play, with the way back to every part; both a finger's size.
        await sheet.getByRole('button', { name: 'Close the settings of Bells' }).click();
        await expect(sheet).toBeHidden();
        const hearing = page.locator('.ens-hearing');
        await hearing.scrollIntoViewIfNeeded();
        await expect(hearing).toContainText('Hearing the others, without "Bells".');
        const everyPart = page.getByRole('button', { name: 'All: hear all the parts' });
        for (const button of [playButton(page), everyPart]) {
            const box = (await button.boundingBox())!;
            expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
            expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
        }
        // Play: counted in, then the piece without the bells. Nothing spills off the side while it plays.
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await expect(said(page)).toHaveText('Hearing the others, without "Bells". Counting in: 4.');
        const heard = (await played(page))!;
        expect(heard.hear).toEqual({ without: 'part-3' });
        expect(heard.from).toBe(-1);
        expect(heard.beats).toHaveLength(4 + 20);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Play');
        // Every part again, in one press; and the three steps taken back, one at a time, leave the example as it was
        // (the example is itself a step, and is left).
        await everyPart.click();
        await expect(said(page)).toHaveText('Hearing all the parts.');
        await expect(hearing).toBeHidden();
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.parts[2].entry).toEqual({ at: 4, whenShorter: 'once' });
        expect(await steps(page)).toEqual({ undo: 1, redo: 3 });
    });

    test('every choice of a part\'s menu can be seen and pressed: it is laid in the sheet, which scrolls what does not fit', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const sheet = inspector(page);
        await sheet.getByRole('button', { name: 'More: move, copy or remove' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        const reached = () => page.locator('.ens-menu-item').evaluateAll((all) => all.map((b) => {
            const r = b.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return `${b.textContent}: ${top === b ? 'reached' : 'cut off'}`;
        }));
        expect(await reached()).toEqual(['Up: reached', 'Down: reached', 'Copy: reached', 'Remove: reached']);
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
        await sheet.getByRole('button', { name: 'More: move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Make a copy' }));
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Bells 2', 'Tune', 'Fruit']);
        await sheet.getByRole('button', { name: 'More: move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Move down' }));
        expect(await names(page)).toEqual(['Drum', 'Bells 2', 'Bells', 'Tune', 'Fruit']);
        await sheet.getByRole('button', { name: 'More: move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Remove' }));
        expect(await names(page)).toEqual(['Drum', 'Bells 2', 'Tune', 'Fruit']);
        await expect(sheet).toBeHidden();
    });

    test('the page is read and tabbed through in the order it is seen: the lanes, then the beat shown, then the piece\'s settings; and back again on a wide window, the focus kept', async ({ page }) => {
        await open(page);
        await example(page);
        const order = () => page.evaluate(() => {
            const groups = ['timeline', 'transport', 'zoom', 'settings'];
            const top = (name: string) => document.querySelector(`.ens-${name}`)!.getBoundingClientRect().top;
            const inPage = [...document.querySelectorAll(groups.map((g) => `.ens-${g}`).join())].map((e) => groups.find((g) => e.classList.contains(`ens-${g}`)));
            // (Groups on one line are in the order of the page there, from the left.)
            const left = (name: string) => document.querySelector(`.ens-${name}`)!.getBoundingClientRect().left;
            return { inPage, onScreen: [...groups].sort((a, b) => Math.round(top(a)) - Math.round(top(b)) || left(a) - left(b)) };
        });
        const inOrder = (order_: string[]) => ({ inPage: order_, onScreen: order_ });
        expect(await order()).toEqual(inOrder(['timeline', 'transport', 'zoom', 'settings']));
        // Tab from the last lane's head goes down the page: the lanes' drawing, then Play and the beat buttons.
        await headOf(page, 'Fruit').focus();
        await page.keyboard.press('Tab');
        expect(await focused(page)).toBe('div "The beats of the piece. Scroll to see more of it."');
        await page.keyboard.press('Tab');
        await expect(playButton(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'Rewind to the start: before the first beat' })).toBeFocused();
        // What is set once for the piece is with its other settings, under the lanes: nothing more stands over them. It
        // is the last of them, tabbed to after the bars, and opens straight under its button.
        const below = async (target: Locator) => (await target.boundingBox())!.y;
        const lanesFoot = await page.locator('.ens-timeline').evaluate((el) => el.getBoundingClientRect().bottom);
        expect(await below(pieceMore(page))).toBeGreaterThan(lanesFoot);
        await page.getByLabel('Tempo').focus();
        await page.keyboard.press('Tab');
        await expect(barsOf(page, 'Tune')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(pieceMore(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(countInList(page)).toBeVisible();
        expect(await below(countInList(page))).toBeGreaterThan(await below(pieceMore(page)));
        expect(await below(countInList(page))).toBeGreaterThan(lanesFoot);
        // What the press opened is the next thing seen and the next thing tabbed to: its three lists come straight after it.
        await page.keyboard.press('Tab');
        await expect(countInList(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(steadyList(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(endsList(page)).toBeFocused();
        // A window made wide: the toolbar's line is over the lanes again, in the page as on the screen, and what had the
        // focus has it. What is set once for the piece is still open, under that line.
        await pieceMore(page).focus();
        await page.setViewportSize(COMPUTER);
        await settled(page);
        expect(await order()).toEqual(inOrder(['transport', 'zoom', 'settings', 'timeline']));
        await expect(pieceMore(page)).toBeFocused();
        expect(Math.round(await below(pieceMore(page)))).toBe(Math.round(await below(playButton(page))));
        await expect(countInList(page)).toBeVisible();
        expect(await below(countInList(page))).toBeGreaterThan(await below(playButton(page)));
        expect(await below(countInList(page))).toBeLessThan(await below(page.locator('.ens-timeline')));
        await page.getByLabel('Tempo').focus();
        await page.setViewportSize(PHONE);
        await settled(page);
        expect(await order()).toEqual(inOrder(['timeline', 'transport', 'zoom', 'settings']));
        await expect(page.getByLabel('Tempo')).toBeFocused();
        expect(await below(pieceMore(page))).toBeGreaterThan(await page.locator('.ens-timeline').evaluate((el) => el.getBoundingClientRect().bottom));
    });
});

/**
 * What a second independent reading found in stage 2 (28 December 2026), each of which the tests above had passed
 * over. They are here as that reading showed them: by what a teacher does, and what is then heard, said or seen.
 */
test.describe('Ensemble: a rehearsal, as a class plays along', () => {
    test.use({ viewport: COMPUTER });
    /** Every text the beat's label has shown from now on, with when it was shown (the page's clock, in milliseconds). */
    const watchBeat = (page: Page) => page.evaluate(() => {
        const label = document.querySelector('#ens-beat')!;
        const seen: { text: string; at: number }[] = [];
        (window as never as { __seen: typeof seen }).__seen = seen;
        new MutationObserver(() => { const text = label.textContent ?? ''; if (seen[seen.length - 1]?.text !== text) seen.push({ text, at: performance.now() }); }).observe(label, { childList: true, characterData: true, subtree: true });
    });
    const seenBeats = (page: Page) => page.evaluate(() => (window as never as { __seen: { text: string; at: number }[] }).__seen);
    const chosenOf = (list: Locator) => list.evaluate((sel: HTMLSelectElement) => sel.options[sel.selectedIndex]?.textContent ?? null);

    test('a change made part of the way through a beat does not begin the beat again: the next comes when it was due, and a note being held is not struck a second time', async ({ page }) => {
        await open(page);
        await example(page);
        // Slow, so that part of the way through a beat is the best part of a second: at 40, a beat is a second and a half.
        await page.getByLabel('Tempo').fill('40');
        await page.getByLabel('Tempo').press('Enter');
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await countInList(page).selectOption({ label: 'None' });
        // The tune alone. Its second note is struck on beat 2 and held for two beats.
        await headOf(page, 'Tune').click();
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await watchBeat(page);
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 2 of 8');
        const first = (await played(page))!;
        await page.waitForTimeout(600);
        await field(page, 'How loud').selectOption({ label: 'Medium' });
        const after = (await played(page))!;
        await expect(beatLabel(page)).toHaveText('Beat 3 of 8', { timeout: 10_000 });
        await playButton(page).click();
        // The sound given after the change carries on from part of the way through beat 2: that beat began before it does.
        expect(after.nth).toBe(first.nth + 1);
        expect(after.from).toBe(1);
        expect(after.into).toBeGreaterThan(1.3);
        expect(after.into).toBeLessThan(2);
        expect(after.beats[0].beat).toBe(1);
        expect(after.beats[0].at).toBeLessThan(-0.4);
        // The note is ringing on, at its new level: struck again, it would be six tenths as loud as it was struck at first.
        const struck = first.beats[1].peak;
        expect(struck).toBeGreaterThan(0.1);
        expect(after.beats[0].peak, 'how loud the rest of beat 2 is, against the note as it was struck').toBeLessThan(struck * 0.3);
        // And beat 3 comes a beat after beat 2 began, not a beat after the change.
        const seen = await seenBeats(page);
        const two = seen.find((b) => b.text === 'Beat 2 of 8')!, three = seen.find((b) => b.text === 'Beat 3 of 8')!;
        expect(three.at - two.at, 'milliseconds from beat 2 to beat 3 (a beat is 1500)').toBeGreaterThan(1200);
        expect(three.at - two.at, 'milliseconds from beat 2 to beat 3 (a beat is 1500)').toBeLessThan(1850);
        // The label never went back to a beat it had left.
        const beats = seen.map((b) => Number(/^Beat (\d+) of/.exec(b.text)?.[1])).filter((n) => !Number.isNaN(n));
        expect(beats).toEqual([...beats].sort((a, b) => a - b));
    });

    test('a change made in the last beat does not begin that beat again: the piece ends when it was due', async ({ page }) => {
        await open(page);
        await example(page);
        await page.getByLabel('Tempo').fill('40');
        await page.getByLabel('Tempo').press('Enter');
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await countInList(page).selectOption({ label: 'None' });
        await headOf(page, 'Drum').click();
        await watchBeat(page);
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8', { timeout: 20_000 });
        const before = (await played(page))!;
        // A third of the way through the last beat (a beat is a second and a half), the drum is made quieter.
        await page.waitForTimeout(500);
        await field(page, 'How loud').selectOption({ label: 'Medium' });
        const after = (await played(page))!;
        // The sound given after the change goes on from part of the way through beat 8: it is not at that beat's start again.
        expect(after.nth).toBe(before.nth + 1);
        expect(after.from).toBe(7);
        expect(after.into).toBeGreaterThan(7.25);
        expect(after.into).toBeLessThan(8);
        expect(after.beats.map((b) => b.beat)).toEqual([7]);
        expect(after.beats[0].at).toBeLessThan(-0.35);
        // What is left of the piece is the rest of that beat, and not a whole beat more.
        expect(after.ends).toBeGreaterThan(0);
        expect(after.ends).toBeLessThan(1.15);
        // And the piece ends a beat after beat 8 began, not a beat after the change.
        await expect(beatLabel(page)).not.toHaveText('Beat 8 of 8', { timeout: 10_000 });
        const seen = await seenBeats(page);
        const at = seen.findIndex((b) => b.text === 'Beat 8 of 8');
        expect(at).toBeGreaterThan(-1);
        expect(seen[at + 1], 'what the label showed after beat 8').toBeTruthy();
        expect(seen[at + 1].at - seen[at].at, 'milliseconds from beat 8 to the end (a beat is 1500)').toBeGreaterThan(1200);
        expect(seen[at + 1].at - seen[at].at, 'milliseconds from beat 8 to the end (a beat is 1500)').toBeLessThan(1850);
    });

    test('a change whose sound takes time to make is heard from where the old sound has got to by then, and the two give way to each other', async ({ page }) => {
        // What is asked of the browser's audio is written down as it is asked: each sound's start (when, and how far
        // into itself), and each level set. And making a sound can be made slow, as it is on a slow tablet.
        await page.addInitScript(() => {
            const w = window as never as { __audio: { starts: { when: number; passed: number; asked: number }[]; levels: { how: string; value: number; at: number }[]; slow: number } };
            w.__audio = { starts: [], levels: [], slow: 0 };
            const start = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, when?: number, passed?: number, ...rest: number[]) {
                w.__audio.starts.push({ when: when ?? -1, passed: passed ?? 0, asked: this.context.currentTime });
                return start.call(this, when, passed, ...rest);
            };
            for (const how of ['setValueAtTime', 'linearRampToValueAtTime'] as const) {
                const real = AudioParam.prototype[how];
                AudioParam.prototype[how] = function (this: AudioParam, value: number, at: number) {
                    w.__audio.levels.push({ how, value, at });
                    return real.call(this, value, at);
                };
            }
            const make = AudioContext.prototype.createBuffer;
            AudioContext.prototype.createBuffer = function (this: AudioContext, ...args: [number, number, number]) {
                const until = performance.now() + w.__audio.slow;
                while (performance.now() < until) { /* busy, as a slow device is */ }
                return make.apply(this, args);
            };
        });
        const audio = () => page.evaluate(() => (window as never as { __audio: { starts: { when: number; passed: number; asked: number }[]; levels: { how: string; value: number; at: number }[] } }).__audio);
        await open(page);
        await example(page);
        // At 60, a beat is a second.
        await page.getByLabel('Tempo').fill('60');
        await page.getByLabel('Tempo').press('Enter');
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await headOf(page, 'Drum').click();
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 2 of 8');
        const first = (await audio()).starts;
        // Without sound from the browser there is nothing to measure here: the audio must be running.
        expect(first, 'sounds started by the browser').toHaveLength(1);
        expect(first[0].passed).toBe(0);
        // Now every sound takes a fifth of a second to get ready, and the drum is made quieter as the piece plays.
        await page.evaluate(() => { (window as never as { __audio: { slow: number } }).__audio.slow = 200; });
        await field(page, 'How loud').selectOption({ label: 'Medium' });
        const after = (await played(page))!;
        const { starts, levels } = await audio();
        expect(starts).toHaveLength(2);
        const [old, next] = starts;
        // The new sound passes over what the old one played while it was being got ready...
        expect(next.passed, 'seconds of the new sound passed over').toBeGreaterThan(0.15);
        expect(next.passed).toBeLessThan(0.6);
        // ...so that when it starts, it is at the place in the piece the old one has reached: to within a thousandth
        // of a second, on the audio's own clock. (The old sound began at the piece's first beat.)
        const oldIsAt = next.when - old.when;
        const newIsAt = after.into + next.passed;
        expect(Math.abs(newIsAt - oldIsAt), `the old sound is ${oldIsAt} s into the piece, the new one ${newIsAt} s`).toBeLessThan(0.001);
        // It was started ahead of time, not asked for late.
        expect(next.when).toBeGreaterThan(next.asked);
        // And over a hundredth of a second from that start the old sound gives way as the new one comes in.
        const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
        const at = (how: string, value: number, when: number): number => levels.filter((l) => l.how === how && l.value === value && near(l.at, when)).length;
        expect([at('setValueAtTime', 1, next.when), at('linearRampToValueAtTime', 0, next.when + 0.01)], 'the old sound gives way').toEqual([1, 1]);
        expect([at('setValueAtTime', 0, next.when), at('linearRampToValueAtTime', 1, next.when + 0.01)], 'the new sound comes in').toEqual([1, 1]);
        expect(levels).toHaveLength(4);
        // The bringing in is the player's alone. The sound it is given is the piece as it is there, the tune's held
        // note sounding: not a copy made to come in from nothing as well, which would dip as the two crossed. (Such a
        // copy starts on what is left of a sum taken away from itself: nothing, to some sixteen places.)
        expect(Math.abs(after.first), 'the first sample of the sound that took over').toBeGreaterThan(1e-9);

        // A new tempo, as slow to make: the place in the piece is kept, though the two sounds run at different speeds.
        // What the old one played while the new was being got ready is passed over as so much music, not so much time.
        await page.getByLabel('Tempo').fill('120');
        await page.getByLabel('Tempo').press('Enter');
        const faster = (await played(page))!;
        const third = (await audio()).starts;
        expect(third).toHaveLength(3);
        const quick = third[2];
        // Where the second sound is in the piece when the third starts, in beats (it is at 60: a second a beat); and the third (at 120: half a second).
        const secondIsAt = after.into + next.passed + (quick.when - next.when);
        const thirdIsAt = faster.into + quick.passed / 0.5;
        expect(quick.passed, 'seconds of the third sound passed over').toBeGreaterThan(0.1);
        expect(Math.abs(thirdIsAt - secondIsAt), `the second sound is ${secondIsAt} beats into the piece, the third ${thirdIsAt}`).toBeLessThan(0.002);
        await playButton(page).click();
    });

    test('a new tempo while the piece plays is taken up from the same place in the music', async ({ page }) => {
        await open(page);
        await example(page);
        await page.getByLabel('Tempo').fill('40');
        await page.getByLabel('Tempo').press('Enter');
        await openPiece(page);
        await countInList(page).selectOption({ label: 'None' });
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 2 of 8');
        await page.waitForTimeout(500);
        await page.getByLabel('Tempo').fill('60');
        await page.getByLabel('Tempo').press('Enter');
        const after = (await played(page))!;
        await playButton(page).click();
        // Still in beat 2, a third of the way through it or more; and the next beat is as far off as the rest of this
        // one takes at the new tempo, where a beat is a second.
        expect(after.from).toBe(1);
        expect(after.into).toBeGreaterThan(1.3);
        expect(after.into).toBeLessThan(2);
        expect(after.beats[1].beat).toBe(2);
        expect(after.beats[1].at).toBeCloseTo(2 - after.into, 3);
    });

    test('a change made while the piece is being counted in: the count goes on from where it was, and a new count-in is counted from its start', async ({ page }) => {
        await open(page);
        await example(page);
        // Slow: at 40, each count is a second and a half.
        await page.getByLabel('Tempo').fill('40');
        await page.getByLabel('Tempo').press('Enter');
        await headOf(page, 'Drum').click();
        await watchBeat(page);
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Count-in: 2 of 4');
        await page.waitForTimeout(400);
        await field(page, 'How loud').selectOption({ label: 'Quiet' });
        const after = (await played(page))!;
        // The sound given carries on in the second count: that count began before it does, and two more follow it.
        expect(after.from).toBe(-1);
        expect(after.into).toBeGreaterThan(-3);
        expect(after.into).toBeLessThan(-2);
        expect(after.beats.filter((b) => b.beat < 0).map((b) => b.beat)).toEqual([-3, -2, -1]);
        expect(after.beats[0].at).toBeLessThan(0);
        await expect(beatLabel(page)).toHaveText('Count-in: 3 of 4', { timeout: 10_000 });
        // The label went from one count to the next and showed nothing else between: not "Before beat 1", and no count twice.
        const shown = (await seenBeats(page)).map((b) => b.text);
        expect(shown.slice(shown.indexOf('Count-in: 1 of 4'))).toEqual(['Count-in: 1 of 4', 'Count-in: 2 of 4', 'Count-in: 3 of 4']);
        // The count-in itself changed while it is being counted: there is no place in the old count to carry on from,
        // so the piece is counted in again, from the start of the new count-in.
        await openPiece(page);
        await countInList(page).selectOption({ label: '2 bars' });
        const again = (await played(page))!;
        expect(again.from).toBe(-1);
        expect(again.into).toBe(-8);
        expect(again.beats.filter((b) => b.beat < 0)).toHaveLength(8);
        expect(again.beats[0].at).toBe(0);
        await playButton(page).click();
    });

    test('the count-in is counted as its bar is: one to four twice for two bars, and "3, 1, 2, 3" where it is not whole bars, with the strong click on 1', async ({ page }) => {
        const counts = async () => (await seenBeats(page)).filter((b) => b.text.startsWith('Count-in')).map((b) => b.text);
        await open(page);
        await example(page);
        await page.getByLabel('Tempo').fill('160');
        await page.getByLabel('Tempo').press('Enter');
        await openPiece(page);
        await countInList(page).selectOption({ label: '2 bars' });
        await watchBeat(page);
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 1 of 8', { timeout: 15_000 });
        await playButton(page).click();
        // Never down, and never on past the bar: no "5 of 8".
        expect(await counts()).toEqual(['1 of 4', '2 of 4', '3 of 4', '4 of 4', '1 of 4', '2 of 4', '3 of 4', '4 of 4'].map((c) => `Count-in: ${c}`));

        // A board of cards starts a piece (counted in for four, as every board is); a tune in three joins it.
        const DRUM = cardBoard('Drum.json', 'syllables', [['ta'], ['ta-di'], ['ta']], { title: 'My Syllable board', instrument: 'drum', tempo: 160 });
        const WALTZ = staveBoard('Waltz.json', tuneOfSteps([[-2, 1], [0, 1], [2, 1]], { time: 3 }));
        await open(page);
        await bring(page, DRUM, WALTZ);
        await expect(heads(page)).toHaveCount(2);
        expect((await piece(page))!).toMatchObject({ time: 3, countIn: 4 });
        await expect(page.locator('.ens-notes li').filter({ hasText: 'count-in' })).toHaveText('A count-in of 4 beats is counted "3, 1, 2, 3". The piece starts on the next 1.');
        await watchBeat(page);
        await playButton(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 1 of 3', { timeout: 15_000 });
        const heard = (await played(page))!;
        await playButton(page).click();
        // The page counts as its own note says, and as the clicks do: the strong click is the second, and is "1".
        expect(await counts()).toEqual(['3 of 3', '1 of 3', '2 of 3', '3 of 3'].map((c) => `Count-in: ${c}`));
        const clicks = heard.beats.filter((b) => b.beat < 0).map((b) => b.peak);
        expect(clicks.indexOf(Math.max(...clicks))).toBe(1);
    });

    test('"Repeat" for the longest part does not cut it short: the piece keeps its length, and says so where the choice was made', async ({ page }) => {
        await open(page);
        await example(page);
        // The example without its bells: the drum repeats, the tune is eight beats and the fruit four.
        await headOf(page, 'Bells').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        await headOf(page, 'Tune').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toHaveText('The piece still ends after bar 2: "Tune" repeating does not make it shorter. You can change that in the piece\'s Settings, under "Ends".');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await expect(told(page)).not.toHaveClass(/refused/);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        expect((await piece(page))!.ends).toBe(8);
        await expect(kindOf(page)).toContainText('Repeats until the piece ends: played once, from bar 1, beat 1 to bar 2, beat 4');
        // Put back to play once, the tune says where the piece ends again: the ending the page kept is no longer said.
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Play once' });
        expect((await piece(page))!.ends).toBeUndefined();
        await expect(endsList(page).locator('option:checked')).toHaveText('When its parts have finished');
    });

    test('the bells set to repeat before the fruit, or after: the same piece, and no refusal by the order the lists are pressed in', async ({ page }) => {
        const all = async (order: readonly string[]) => {
            await open(page);
            await example(page);
            for (const name of order) {
                await headOf(page, name).click();
                await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
                await expect(field(page, 'Repeat: when its music ends').locator('option:checked')).toHaveText('Repeat');
                await headOf(page, name).click();
            }
            // The piece's own name for itself is new each time the page is opened: every part of it but that.
            const { id: _own, ...rest } = (await piece(page))! as Shown & { id: string };
            return rest;
        };
        const one = await all(['Tune', 'Bells', 'Fruit']);
        // With the tune and the bells repeating, only the fruit's four beats would say where the piece ends, before
        // the bells have come in: it keeps its two bars, and what is said counts as the settings do, in bars.
        expect(one.ends).toBe(8);
        expect(one.parts.map((p) => p.entry.whenShorter)).toEqual(['ostinato', 'ostinato', 'ostinato', 'ostinato']);
        expect(await all(['Bells', 'Tune', 'Fruit'])).toEqual(one);
        expect(await all(['Fruit', 'Tune', 'Bells'])).toEqual(one);
        // Said where the choice was made, with the bar and the beat the bells come in on.
        await open(page);
        await example(page);
        await headOf(page, 'Tune').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await headOf(page, 'Bells').click();
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toHaveText('The piece still ends after bar 2, as "Bells" comes in on bar 2, beat 1. You can change that in the piece\'s Settings, under "Ends".');
        await expect(told(page)).not.toHaveClass(/refused/);
    });

    test('after Undo, every list in a part\'s settings shows what the piece has: how it is shown, and where its do is', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await openMore(page);
        await field(page, 'Shown as').selectOption({ label: 'Hand signs' });
        await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
        expect(await chosenOf(field(page, 'Key'))).toBe('G, as "Tune" has');
        await page.getByRole('button', { name: 'Undo' }).click();
        // The piece has hand signs, with do where the bells were made, and both lists say so.
        expect((await piece(page))!.parts[2]).toMatchObject({ shown: { as: 'cards', set: 'handsigns' } });
        expect((await piece(page))!.parts[2].tonic).toBeUndefined();
        expect(await chosenOf(field(page, 'Shown as'))).toBe('Hand signs');
        expect(await chosenOf(field(page, 'Key'))).toBe('C, as it was made');

        // Three tunes in three places. The first is put where the third is; the second is taken out, and put back by Undo.
        const LOW = cardBoard('Low bells.json', 'pitch', [['do', 2], ['mi', 2]], { title: 'My Pitch board' });
        const HIGH = cardBoard('High bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 62 });
        const IN_F = staveBoard('Tune in F.json', tuneOfSteps([[1, 1], [2, 1], [3, 2]], { tonic: 53 }));
        await open(page);
        await bring(page, LOW, HIGH, IN_F);
        await expect(heads(page)).toHaveCount(3);
        await headOf(page, 'Low bells').click();
        await openMore(page);
        await field(page, 'Key').selectOption({ label: 'F, as "Tune in F" has' });
        const tonic = (await piece(page))!.parts[0].tonic;
        expect(tonic).toBe(65);
        await headOf(page, 'High bells').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await headOf(page, 'Low bells').click();
        expect(await chosenOf(field(page, 'Key'))).toBe('F, as "Tune in F" has');
        await page.getByRole('button', { name: 'Undo' }).click();
        // The first set of bells was not touched by that Undo: it is in F still, in the piece and in the list.
        expect((await piece(page))!.parts[0].tonic).toBe(tonic);
        expect(await chosenOf(field(page, 'Key'))).toBe('F, as "Tune in F" has');
        expect(await field(page, 'Key').locator('option').allTextContents()).toEqual(['C, as it was made', 'D, as "High bells" has', 'F, as "Tune in F" has']);
    });

    test('the tonic that is tried is one sound, whichever way the lane is drawn', async ({ page }) => {
        const tried = async (shownAs: string | null) => {
            await open(page);
            await example(page);
            if (shownAs !== null) {
                await headOf(page, 'Bells').click();
                await openMore(page);
                await field(page, 'Shown as').selectOption({ label: shownAs });
                await headOf(page, 'Bells').click();
            }
            await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
            await expect(told(page)).toHaveText('"Bells" is now in G here (made in C). Its own music is not changed, and Undo puts it back.');
            return (await piece(page))!.parts[2].tonic;
        };
        expect([await tried(null), await tried('Hand signs'), await tried('The stave')]).toEqual([67, 67, 67]);
    });

    test('Escape while the handle is held gives the slide up: the part stays where it was, its settings stay open, and letting go moves nothing', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const handle = page.locator('.ens-handle');
        const from = (await handle.boundingBox())!;
        const seventh = await cell(page, 2, 6);
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(seventh.x + 6, from.y + from.height / 2, { steps: 6 });
        await expect(handle).toHaveClass(/sliding/);
        const undoable = (await steps(page)).undo;
        await page.keyboard.press('Escape');
        await expect(said(page)).toHaveText('The part is left where it was.');
        await expect(handle).not.toHaveClass(/sliding/);
        await expect(inspector(page)).toBeVisible();
        await page.mouse.up();
        expect((await piece(page))!.parts[2].entry.at).toBe(4);
        expect((await steps(page)).undo).toBe(undoable);
        // The handle is back where the bells come in; and a second Escape, with nothing held, puts the settings away.
        expect(Math.round((await handle.boundingBox())!.x)).toBe(Math.round(from.x));
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
    });

    /** A piece longer than a phone's lanes: sixteen beats of Ta, and two notes on bells, whose part is chosen. Fast, so that a test is short. */
    const longOnAPhone = async (page: Page) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page);
        await bring(page, cardBoard('long.json', 'syllables', Array.from({ length: 16 }, () => ['ta'] as const)), TWO_NOTES);
        await expect(heads(page)).toHaveCount(2);
        await page.getByLabel('Tempo', { exact: true }).fill('150');
        await page.getByLabel('Tempo', { exact: true }).press('Enter');
        await step(page, 1);
    };
    /** Where something is across the lanes' window: from its left to its right, and the window's width. */
    const across = (target: Locator) => target.evaluate((el) => {
        const r = el.getBoundingClientRect(), s = document.querySelector('.ens-scroll')!.getBoundingClientRect();
        return { from: r.left - s.left, to: r.right - s.left, of: s.width };
    });
    const handle = (page: Page) => page.locator('.ens-handle');
    /** A beat comes and goes in two fifths of a second: it is looked for on every frame. */
    const untilBeat = (page: Page, beat: number) => page.waitForFunction((n) => Number(/^Beat (\d+)/.exec(document.querySelector('#ens-beat')!.textContent!)?.[1] ?? 0) >= n, beat);
    const scrolledTo = (page: Page) => page.locator('.ens-scroll').evaluate((el) => el.scrollLeft);
    /** The first beat that is not all in the lanes' window, as they are now: once it sounds, the lanes have to have gone on to show it. */
    const firstOutside = async (page: Page) => {
        const lanes = (await page.locator('.ens-scroll').boundingBox())!;
        for (let beat = 1; ; beat++) { const at = await cell(page, 0, beat - 1); if (at.x + at.width > lanes.x + lanes.width) return beat; }
    };

    test('while the piece plays, the lanes keep still under a finger that holds a part\'s handle: the part stays where it is, and the lanes go on with the beat once it is let go, however the piece was started', async ({ page }) => {
        // (Where a key was the last thing used, the browser takes the handle, once it is held, for one that the keyboard is on.)
        for (const [how, by] of [['by a press on Play', 'the mouse'], ['by Enter on Play', 'the mouse'], ['and a tempo typed as it plays', 'a finger']] as const) await test.step(`${how}, held by ${by}`, async () => {
            const press = await hand(page, by);
            await longOnAPhone(page);
            await step(page, 3);
            await heads(page).nth(1).locator('.ens-head-pick').click();
            await settled(page);
            const outside = await firstOutside(page);
            if (how === 'by Enter on Play') { await playButton(page).focus(); await page.keyboard.press('Enter'); } else await playButton(page).click();
            if (how === 'and a tempo typed as it plays') { await tempoBox(page).fill('149'); await tempoBox(page).press('Enter'); }
            const from = (await handle(page).boundingBox())!, x = from.x + from.width / 2, y = from.y + from.height / 2;
            await press.down(x, y);
            await expect(page.locator('.ens-handle-says'), 'it is held').toHaveText('beat 1');
            const lanes = await scrolledTo(page);
            await untilBeat(page, outside);
            expect(await scrolledTo(page), 'the lanes').toBe(lanes);
            await press.to(x + 1, y);
            expect(await handle(page).boundingBox(), 'the handle').toEqual(from);
            await press.up();
            // (A key that does not move the handle does not take it for the keyboard's either.)
            if (how === 'by Enter on Play') await page.keyboard.press('Shift');
            expect((await piece(page))!.parts[1].entry.at, 'the part').toBe(0);
            expect((await piece(page))!.parts, 'and the piece').toHaveLength(2);
            await expect.poll(() => scrolledTo(page), 'the lanes have gone on').toBeGreaterThan(lanes);
        });
    });

    test('a handle that a pointer has had hold of stays in the lanes\' window as any does that the keyboard is on: moved with the arrow keys next, left and come back to with Tab while the piece plays, and held as it ends', async ({ page }) => {
        await longOnAPhone(page);
        await heads(page).nth(1).locator('.ens-head-pick').click();
        const inTheWindow = async (when: string) => {
            const { from, to, of } = await across(handle(page));
            expect(from, when).toBeGreaterThanOrEqual(0);
            expect(to, when).toBeLessThanOrEqual(of);
        };
        await pressAt(page, handle(page));
        await expect(handle(page)).toBeFocused();
        for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowRight'); await inTheWindow(`on beat ${i + 2}`); }
        expect((await piece(page))!.parts[1].entry.at).toBe(12);
        // Pressed again where it is now, and left for Play: the lanes go to the beat that sounds, and back to the handle as it is come to.
        await pressAt(page, handle(page));
        await playButton(page).focus();
        await page.keyboard.press('Enter');
        await untilBeat(page, 2);
        expect((await across(handle(page))).from, 'the lanes are at the first beats, with the handle out of their window').toBeGreaterThan((await across(handle(page))).of);
        await page.locator('.ens-scroll').focus();
        await page.keyboard.press('Tab');
        await expect(handle(page)).toBeFocused();
        await untilBeat(page, 5);
        await inTheWindow('while beat 5 sounds');
        // Held as the piece comes to its end, the lanes do not go back to its first beat under the pointer. (On from beat 14, by the ruler.)
        const late = await cell(page, 0, 13);
        await page.mouse.click(late.x + late.width / 2, late.top - late.ruler / 2);
        await expect(beatLabel(page)).toHaveText(/^Beat 1[456] of 16$/);
        const at = (await handle(page).boundingBox())!;
        await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
        await page.mouse.down();
        await expect(page.locator('.ens-handle-says'), 'it is held').toHaveText('beat 13');
        const lanes = await scrolledTo(page);
        await expect(said(page)).toHaveText('The piece has ended.');
        await settled(page);
        expect(await scrolledTo(page), 'the lanes, as the piece ends').toBe(lanes);
        await page.mouse.up();
        await inTheWindow('and once it is let go of');
    });

    test('while the piece plays, the lanes keep still under whatever the mouse is held on: the beat pressed on the ruler is the beat it goes on from, the lane pressed is the part that is opened, and the lanes go on with the beat once it is let go', async ({ page }) => {
        /** The beat that was gone back to, from a later one: as the label has shown it. */
        const wentBackTo = async () => (await seenBeats(page)).map((b) => Number(/^Beat (\d+)/.exec(b.text)?.[1])).find((beat, i, all) => i > 0 && beat < all[i - 1]);
        for (const what of ['the ruler', 'a lane'] as const) await test.step(what, async () => {
            await longOnAPhone(page);
            await step(page, 3);
            const third = await cell(page, 0, 2), outside = await firstOutside(page);
            await watchBeat(page);
            await playButton(page).click();
            const x = third.x + third.width / 2, y = what === 'the ruler' ? third.top - third.ruler / 2 : third.top + third.height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            // A hand is not quite still: the mouse moves a little while it is held down.
            await page.mouse.move(x + 2, y);
            const lanes = await scrolledTo(page);
            await untilBeat(page, outside);
            expect(await scrolledTo(page), 'the lanes').toBe(lanes);
            await page.mouse.up();
            if (what === 'the ruler') await expect.poll(wentBackTo, 'the beat that was pressed').toBe(3);
            else await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('long');
            await expect.poll(() => scrolledTo(page), 'the lanes have gone on').toBeGreaterThan(lanes);
        });
    });

    test('while the piece plays, the lanes keep still under a finger held on them, or on a part\'s handle, as they do under the mouse, for as long as it is down: the beat pressed on the ruler is the beat it goes on from', async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage(), touch = await context.newCDPSession(page);
        /**
         * A finger put down and held there, as the browser makes it on a phone. When it has been down for some two thirds of a
         * second the browser asks for the phone's menu, and before it, on some things, says that a mouse has been moved with
         * nothing held down; and the finger is down still. (A touch that a test sends as a touch is not asked that for.)
         */
        const at = { x: 0, y: 0 };
        const hold = async (x: number, y: number) => {
            Object.assign(at, { x, y });
            await page.evaluate(() => { (window as any).__asked = 0; document.addEventListener('contextmenu', (e) => { if (e.isTrusted) (window as any).__asked++; }, true); });
            await touch.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
            void touch.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 }).catch(() => {});
        };
        const letGo = async () => {
            expect(await page.evaluate(() => (window as any).__asked), 'the browser has asked for the menu, with the finger down').toBeGreaterThan(0);
            // (The page is looking out for it before the finger is lifted. Asked for both at once, the browser may lift the finger first.)
            await page.evaluate(() => { (window as any).__lifted = new Promise<void>((done) => document.addEventListener('touchend', () => done(), { capture: true, once: true })); });
            void touch.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 }).catch(() => {});
            await page.evaluate(() => (window as any).__lifted);
            await touch.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
        };
        await longOnAPhone(page);
        await heads(page).nth(1).locator('.ens-head-pick').click();
        await settled(page);
        await playButton(page).click();
        const box = (await handle(page).boundingBox())!;
        await hold(box.x + box.width / 2, box.y + box.height / 2);
        const first = await scrolledTo(page);
        await untilBeat(page, 9);
        expect(await scrolledTo(page), 'the lanes, under a finger on the handle').toBe(first);
        await letGo();
        await playButton(page).click();
        expect((await piece(page))!.parts[1].entry.at, 'the part').toBe(0);

        await longOnAPhone(page);
        await step(page, 3);
        const third = await cell(page, 0, 2);
        await watchBeat(page);
        await playButton(page).click();
        await hold(third.x + third.width / 2, third.top - third.ruler / 2);
        const lanes = await scrolledTo(page);
        await untilBeat(page, 10);
        expect(await scrolledTo(page), 'the lanes, under a finger on them').toBe(lanes);
        await letGo();
        await expect.poll(() => scrolledTo(page), 'the lanes go on once it is lifted').toBeGreaterThan(lanes);
        await context.close();
    });

    // The browser takes the finger's press from the page there and then, as it begins to slide what is under it.
    test('slid back along with a finger while the piece plays, the lanes stay where they have been put for as long as the finger is down, moving or still; lifted, they go on with the beat', async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage(), touch = await context.newCDPSession(page);
        await longOnAPhone(page);
        await playButton(page).tap();
        await untilBeat(page, 8);
        expect(await scrolledTo(page), 'the lanes have gone on with the beat').toBeGreaterThan(30);
        const at = (await page.locator('.ens-canvas').boundingBox())!, from = { x: at.x + 30, y: at.y + 60 };
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        for (let i = 1; i <= 10; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + i * 20, y: from.y }] });
        await expect.poll(() => scrolledTo(page), 'they are slid back to the first beats').toBe(0);
        await untilBeat(page, 12);
        expect(await scrolledTo(page), 'with the finger down still').toBe(0);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect.poll(() => scrolledTo(page), 'lifted').toBeGreaterThan(30);
        await context.close();
    });

    // As a call comes in, or the phone's own menu is drawn down over the page: no finger is lifted from it, and none is on it.
    test('a finger that the phone takes away from the page, while the piece plays, holds the lanes no longer: they go on with the beat', async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage(), touch = await context.newCDPSession(page);
        await longOnAPhone(page);
        await playButton(page).tap();
        await untilBeat(page, 2);
        const third = await cell(page, 0, 2);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: third.x + third.width / 2, y: third.top - third.ruler / 2 }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        await expect.poll(() => scrolledTo(page)).toBeGreaterThan(30);
        await context.close();
    });

    for (const how of ['slid along', 'resting on'] as const) test(`two fingers ${how} the lanes while the piece plays, and one of them lifted: the lanes keep still for as long as the other is down; both lifted, they go on with the beat`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage(), touch = await context.newCDPSession(page);
        const fingers = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number; id: number }[]) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
        await longOnAPhone(page);
        await playButton(page).tap();
        await untilBeat(page, 2);
        const at = (await page.locator('.ens-canvas').boundingBox())!, outside = await firstOutside(page);
        const one = { x: at.x + 40, y: at.y + 60, id: 1 }, two = { x: at.x + 160, y: at.y + 60, id: 2 };
        await fingers('touchStart', one);
        await fingers('touchMove', one, two);
        if (how === 'slid along') for (let i = 1; i <= 8; i++) await fingers('touchMove', { ...one, x: one.x + i * 5 }, { ...two, x: two.x + i * 5 });
        // (The one lifted is the one that is named.)
        await fingers('touchEnd', how === 'slid along' ? { ...one, x: one.x + 40 } : one);
        const lanes = await scrolledTo(page);
        await untilBeat(page, outside + 2);
        expect(await scrolledTo(page), 'with one finger down still').toBe(lanes);
        await fingers('touchEnd');
        await expect.poll(() => scrolledTo(page), 'both lifted').toBeGreaterThan(lanes);
        await context.close();
    });

    // (A finger's click comes a moment after it is lifted, and what was pressed has to be there for it still.)
    for (const by of ['the mouse', 'a finger'] as const) test(`what is held by ${by} as the piece comes to its end is let go of as it was pressed: on Pause it does not start the piece again; off a lane, or on it, the lanes go back to the start; and on the ruler the beat pressed is the one shown`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: by === 'a finger', isMobile: by === 'a finger' });
        const page = await context.newPage(), { down, to, up } = await hand(page, by);
        // Which is first, that click or what the page puts off for a moment as the finger is lifted, is chance: here it is always what was put off.
        if (by === 'a finger') await page.addInitScript(() => {
            const later = window.setTimeout as (done: () => void, ms?: number) => number;
            let lifted = false;
            for (const on of ['pointerup', 'touchend']) { window.addEventListener(on, () => { lifted = true; }, true); window.addEventListener(on, () => { lifted = false; }); }
            (window as any).setTimeout = (done: () => void, ms = 0) => { if (!lifted || ms > 0) return later(done, ms); queueMicrotask(done); return 0; };
        });
        for (const [what, off] of [['Pause', false], ['a lane', false], ['a lane', true], ['the ruler', false]] as const) await test.step(`${what}${off ? ', let go of off it' : ''}`, async () => {
            await longOnAPhone(page);
            await step(page, 12);
            await playButton(page).click();
            await untilBeat(page, 14);
            const box = (await playButton(page).boundingBox())!, twelfth = await cell(page, 0, 11);
            const x = what === 'Pause' ? box.x + 20 : twelfth.x + twelfth.width / 2, y = what === 'Pause' ? box.y + 20 : what === 'a lane' ? twelfth.top + 40 : twelfth.top - twelfth.ruler / 2;
            await down(x, y);
            const lanes = await scrolledTo(page);
            expect(lanes, 'they have gone on with the beat').toBeGreaterThan(100);
            await expect(said(page)).toHaveText('The piece has ended.');
            await settled(page);
            await expect(playButton(page), 'as it was pressed').toHaveText('Pause');
            expect(await scrolledTo(page), 'as they were pressed').toBe(lanes);
            // (Upwards: a finger that goes down the page a little way slides nothing.)
            if (off) for (const nearer of [0.5, 0.1]) await to(x, twelfth.top * nearer);
            await up();
            // For longer than the page waits for a finger's click, and than the piece would take to sound its first beat; and it is asked
            // once, there and then: begun again, the piece would come to its end again, and say what it says now.
            await page.waitForTimeout(600);
            expect(await api(page, 'playing'), 'it has ended').toMatchObject({ playing: false });
            await expect(playButton(page)).toHaveText('Play');
            await expect(beatLabel(page)).toHaveText(what === 'the ruler' ? 'Beat 12 of 16' : 'Before beat 1 of 16');
            if (what !== 'the ruler') await expect.poll(() => scrolledTo(page), 'the lanes').toBe(0);
            if (what === 'a lane') await expect(inspector(page).filter({ has: page.getByRole('heading', { name: 'long' }) }), 'the lane pressed has its settings open, and one let go of off it has not').toBeVisible({ visible: !off });
            if (what === 'Pause') {
                // They went back to the start that once. Slid along after it, they stay where they are put, whatever is changed.
                await page.locator('.ens-scroll').evaluate((el) => { el.scrollLeft = 120; });
                await tempoBox(page).fill('140');
                await tempoBox(page).press('Enter');
                await settled(page);
                expect(await scrolledTo(page), 'slid along, and the tempo changed').toBe(120);
            }
        });
        await context.close();
    });

    // Drawn, what was typed would move the handle, and make the piece longer and every beat narrower, under what is pressed.
    test('Space held on Pause as the piece comes to its end, and let go of after it, does not start the piece again', async ({ page }) => {
        await longOnAPhone(page);
        await step(page, 13);
        await playButton(page).click();
        await untilBeat(page, 14);
        await playButton(page).focus();
        await page.keyboard.down('Space');
        await expect(said(page)).toHaveText('The piece has ended.');
        await page.keyboard.up('Space');
        // (Asked once, after longer than the piece would take to sound its first beat.)
        await page.waitForTimeout(600);
        expect(await api(page, 'playing'), 'it has ended').toMatchObject({ playing: false });
        await expect(playButton(page)).toHaveText('Play');
        await expect(playButton(page)).toBeFocused();
    });

    // How long the sound takes to make is the device's. (Here the page is kept at it: the first press is not answered for a second and a half.)
    for (const by of ['the mouse', 'a finger', 'Enter'] as const) test(`Play pressed again by ${by} while the page is still making the sound is not taken for Pause: the piece plays, and the next press pauses it`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: COMPUTER, hasTouch: by === 'a finger' });
        const page = await context.newPage();
        await open(page);
        await example(page);
        await playButton(page).focus();
        await playButton(page).evaluate((play) => {
            const came: number[] = (window as any).__came = [];
            play.addEventListener('click', () => { came.push(performance.now()); }, true);
            play.addEventListener('click', () => { const until = performance.now() + 1500; while (performance.now() < until); }, { capture: true, once: true });
        });
        const browserItself = await context.newCDPSession(page), box = (await playButton(page).boundingBox())!, place = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        // Down and up at once, and not waited for: the page answers neither until it is done with the press before.
        const press = (): Promise<unknown> => by === 'Enter' ? Promise.all((['keyDown', 'keyUp'] as const).map((type) => browserItself.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) })))
            : by === 'a finger' ? Promise.all([browserItself.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [place] }), browserItself.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })])
            : Promise.all((['mousePressed', 'mouseReleased'] as const).map((type) => browserItself.send('Input.dispatchMouseEvent', { type, ...place, button: 'left', clickCount: 1 })));
        const first = press();
        await page.waitForTimeout(700);
        await Promise.all([first, press()]);
        const came = () => page.evaluate(() => (window as any).__came as number[]);
        await expect.poll(async () => (await came()).length, 'both presses have come to the page').toBe(2);
        expect((await came())[1] - (await came())[0], 'the second only once the first was answered').toBeGreaterThan(1450);
        await settled(page);
        expect(await api(page, 'playing'), 'it plays').toMatchObject({ playing: true });
        await expect(playButton(page)).toHaveText('Pause');
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Play');
        expect(await api(page, 'playing'), 'paused by the next').toMatchObject({ playing: false });
        await context.close();
    });

    test('Enter on Play, and a space typed in a box, are no press that is held: the lanes go on with the beat; and as the space comes up, a press begun meanwhile with the mouse is not over', async ({ page }) => {
        await longOnAPhone(page);
        const outside = await firstOutside(page), start = await scrolledTo(page);
        await playButton(page).press('Enter');
        await untilBeat(page, outside + 1);
        await expect.poll(() => scrolledTo(page), 'after Enter').toBeGreaterThan(start);
        await tempoBox(page).focus();
        await page.keyboard.down('Space');
        const typed = await scrolledTo(page);
        await untilBeat(page, outside + 3);
        await expect.poll(() => scrolledTo(page), 'the space is held').toBeGreaterThan(typed);
        // On a lane, as the hand that typed is still coming up.
        const at = (await page.locator('.ens-canvas').boundingBox())!;
        await page.mouse.move(at.x + 60, at.y + 60);
        await page.mouse.down();
        await page.keyboard.up('Space');
        const lanes = await scrolledTo(page);
        await untilBeat(page, outside + 6);
        expect(await scrolledTo(page), 'the mouse is down still').toBe(lanes);
        await page.mouse.up();
        await expect.poll(() => scrolledTo(page), 'let go of').toBeGreaterThan(lanes);
    });

    test('a place typed for a part is not drawn while the next press is held, though the piece plays: the beat pressed on the ruler is the beat that was seen there', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await tempoBox(page).fill('80');
        await tempoBox(page).press('Enter');
        await settled(page);
        const sixth = await cell(page, 0, 5), was = await handle(page).boundingBox();
        await watchBeat(page);
        await playButton(page).click();
        await untilBeat(page, 1);
        await field(page, 'bar').focus();
        await retype(page, '3');
        await page.mouse.move(sixth.x + sixth.width / 2, sixth.top - sixth.ruler / 2);
        await page.mouse.down();
        const beat = Number(/^Beat (\d+)/.exec((await beatLabel(page).textContent())!)![1]);
        expect((await piece(page))!.parts[2].entry.at, 'it is taken as the press goes down').toBe(8);
        await untilBeat(page, beat + 1);
        expect(await handle(page).boundingBox(), 'a beat later, held').toEqual(was);
        await page.mouse.up();
        const heard = async () => (await seenBeats(page)).map((b) => Number(/^Beat (\d+)/.exec(b.text)?.[1] ?? 0));
        await expect.poll(async () => (await heard()).find((beat, i, all) => i > 0 && beat > all[i - 1] + 1), 'the beat it goes on from').toBe(6);
        expect((await handle(page).boundingBox())!.x, 'and it is drawn, let go of').not.toBe(was!.x);
    });

    for (const [by, width, height] of [['the mouse', 1280, 800], ['a finger', 390, 844]] as const) test(`slid by its handle while the piece plays, with a place just typed for it, a part goes from where it was seen to be (${by}, ${width} x ${height})`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: by === 'a finger' });
        const page = await context.newPage(), { down, to, up } = await hand(page, by);
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await playButton(page).click();
        await untilBeat(page, 1);
        await field(page, 'bar').focus();
        await retype(page, '1');
        await handle(page).scrollIntoViewIfNeeded();
        const was = (await handle(page).boundingBox())!, x = was.x + was.width / 2, y = was.y + was.height / 2, column = (await cell(page, 2, 5)).x - (await cell(page, 2, 4)).x;
        await down(x, y);
        const beat = Number(/^Beat (\d+)/.exec((await beatLabel(page).textContent())!)![1]);
        expect((await piece(page))!.parts[2].entry.at, 'it is taken as the press goes down').toBe(0);
        await untilBeat(page, beat + 1);
        expect(await handle(page).boundingBox(), 'a beat later, held').toEqual(was);
        await to(x + column, y);
        await expect(page.locator('.ens-handle-says')).toHaveText('bar 2, beat 2');
        await up();
        await expect(handle(page)).toHaveAttribute('aria-valuetext', 'bar 2, beat 2');
        expect((await piece(page))!.parts[2].entry.at).toBe(5);
        await context.close();
    });

    // (A tap has its click at once. After a slide there is none, and the page waits for it all the same.)
    for (const last of ['a tap on nothing', 'a slide along the lanes'] as const) test(`a finger put down again as soon as it has been lifted finds the lanes still, too: what its last press waited for is not done under it (${last})`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage(), { down, to, up } = await hand(page, 'a finger');
        await longOnAPhone(page);
        await playButton(page).tap();
        await untilBeat(page, 2);
        // At once after it, a finger on the beats over the lanes, held for longer than a click is waited for.
        const nothing = (await beatLabel(page).boundingBox())!, third = await cell(page, 0, 2);
        if (last === 'a tap on nothing') await down(nothing.x + nothing.width / 2, nothing.y + nothing.height / 2);
        else {
            await down(third.x, third.top + third.height / 2);
            for (let i = 1; i <= 6; i++) await to(third.x + i * 10, third.top + third.height / 2);
        }
        await up();
        await down(third.x + third.width / 2, third.top - third.ruler / 2);
        const lanes = await scrolledTo(page);
        await untilBeat(page, 10);
        expect(await scrolledTo(page), 'the lanes, under it').toBe(lanes);
        await up();
        await context.close();
    });

    test('on a phone all of what a finger presses of a handle is in the lanes at the piece\'s first beat, and taken hold of by either side of it a hand that shakes moves nothing', async ({ page }) => {
        await longOnAPhone(page);
        await heads(page).nth(1).locator('.ens-head-pick').click();
        await settled(page);
        const { from, to, of } = await across(handle(page));
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeLessThanOrEqual(of);
        expect(to - from, 'a finger wide').toBeGreaterThanOrEqual(44);
        // What is seen of it is on the beat's own edge, as it is on every other beat.
        const grip = await page.locator('.ens-handle-grip').evaluate((el) => { const r = el.getBoundingClientRect(); return (r.left + r.right) / 2; });
        expect(Math.abs(grip - (await cell(page, 1, 0)).x), 'the grip, from the first beat\'s edge').toBeLessThanOrEqual(2);
        const box = (await handle(page).boundingBox())!, y = box.y + box.height / 2, column = (await cell(page, 1, 1)).x - (await cell(page, 1, 0)).x;
        for (const x of [box.x + 1, box.x + box.width - 2]) {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + column / 3, y);
            await page.mouse.up();
            expect((await piece(page))!.parts[1].entry.at, 'where it was').toBe(0);
        }
        // Slid by the width of three beats, from its side: three beats later.
        await page.mouse.move(box.x + box.width - 2, y);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 2 + column * 3, y, { steps: 5 });
        await page.mouse.up();
        expect((await piece(page))!.parts[1].entry.at).toBe(3);
    });

    test('moved by the keyboard, a part\'s handle stays in the lanes\' window, while the piece plays too; left, the lanes go on with the beat', async ({ page }) => {
        await longOnAPhone(page);
        await heads(page).nth(1).locator('.ens-head-pick').click();
        // To the handle by the keyboard, from the last control before it.
        await page.locator('.ens-scroll').focus();
        await page.keyboard.press('Tab');
        await expect(handle(page)).toBeFocused();
        const inTheWindow = async (when: string) => {
            const { from, to, of } = await across(handle(page));
            expect(from, when).toBeGreaterThanOrEqual(0);
            expect(to, when).toBeLessThanOrEqual(of);
        };
        for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowRight'); await inTheWindow(`on beat ${i + 2}`); }
        expect((await piece(page))!.parts[1].entry.at).toBe(12);
        for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowLeft'); await inTheWindow(`back on beat ${12 - i}`); }
        expect((await piece(page))!.parts[1].entry.at).toBe(0);
        // Played, with the focus come back to the handle: what has the focus stays in sight as the beat goes on.
        await playButton(page).focus();
        await page.keyboard.press('Enter');
        await page.locator('.ens-scroll').focus();
        await page.keyboard.press('Tab');
        await expect(handle(page)).toBeFocused();
        await untilBeat(page, 7);
        await inTheWindow('while beat 7 sounds');
        await page.keyboard.press('Tab');
        await expect.poll(() => scrolledTo(page), 'the lanes go on with the beat').toBeGreaterThan(100);
    });

    test('Enter held on a tonic that is tried tries it once: the key\'s repeats do not press Undo, where the focus has gone', async ({ page }) => {
        await open(page);
        await example(page);
        await page.getByRole('button', { name: 'Try "Bells" in G' }).focus();
        await page.keyboard.down('Enter');
        expect((await piece(page))!.parts[2].tonic).toBe(67);
        await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
        // The key repeats: more keydowns with the key still down.
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        expect((await piece(page))?.parts[2].tonic).toBe(67);
        expect((await piece(page))!.parts).toHaveLength(4);
        // Let go and pressed again, Enter is a press of Undo, as the focus says.
        await page.keyboard.press('Enter');
        expect((await piece(page))!.parts[2].tonic).toBeUndefined();
    });

    test('a part that is silent in the piece and is listened to alone is heard, and its settings say why', async ({ page }) => {
        const heardThough = page.locator('.ens-heard');
        await open(page);
        await example(page);
        await openPiece(page);
        await steadyList(page).selectOption({ label: 'Off' });
        await countInList(page).selectOption({ label: 'None' });
        await headOf(page, 'Bells').click();
        await field(page, 'How loud').selectOption({ label: 'Silent' });
        expect(await chosenOf(field(page, 'How loud'))).toBe('Silent');
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        // Heard alone, it is heard. "How loud" says what the piece has, and a line under the lists says why the part is
        // heard all the same, inside its settings. The piece is not changed by listening.
        expect(await chosenOf(field(page, 'How loud'))).toBe('Silent');
        await expect(heardThough).toHaveText('"Bells" is silent in the piece. It is heard now because it is listened to alone.');
        await expect(heardThough).toBeVisible();
        expect(await heardThough.evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        expect((await piece(page))!.parts[2].sound).toMatchObject({ muted: true });
        await playButton(page).click();
        const heard = (await played(page))!;
        await playButton(page).click();
        expect(Math.max(...heard.beats.map((b) => b.peak))).toBeGreaterThan(0.15);
        // The others without it, and every part: it is not heard, and there is nothing more to say.
        await field(page, 'Listen to').selectOption({ label: 'The other parts' });
        await expect(heardThough).toHaveCount(0);
        await field(page, 'Listen to').selectOption({ label: 'All the parts' });
        await expect(heardThough).toHaveCount(0);
        // Another part listened to alone: these bells are not heard, and are silent with no more to say.
        await headOf(page, 'Tune').click();
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await headOf(page, 'Bells').click();
        await expect(heardThough).toHaveCount(0);
        // A part that is not silent, listened to alone, has nothing to explain.
        await field(page, 'How loud').selectOption({ label: 'Quiet' });
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await expect(heardThough).toHaveCount(0);
        expect(await field(page, 'How loud').locator('option').allTextContents()).toEqual(['Loud', 'Medium', 'Quiet', 'Silent']);
    });

    test('a double press on what opens with one press leaves it open: what is set once for the piece, a lane\'s head, its lane, and a part\'s "Settings" and More', async ({ page }) => {
        await open(page);
        await example(page);
        // What is set once for the piece, with no part chosen: nothing on the page moves between the two presses.
        await pieceMore(page).dblclick();
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
        await expect(countInList(page)).toBeVisible();
        // A single press puts them away, as before.
        await pieceMore(page).click();
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'false');
        await headOf(page, 'Bells').dblclick();
        await expect(inspector(page)).toBeVisible();
        await expect(headOf(page, 'Bells')).toHaveAttribute('aria-expanded', 'true');
        await headOf(page, 'Bells').click();
        await expect(inspector(page)).toBeHidden();
        // The lane itself, pressed twice.
        const lane = await cell(page, 3, 2);
        await page.mouse.dblclick(lane.x + lane.width / 2, lane.top + lane.height / 2);
        await expect(inspector(page)).toBeVisible();
        await expect(headOf(page, 'Fruit')).toHaveAttribute('aria-expanded', 'true');
        // In a high window neither "Settings" nor More moves as it opens what it opens: both presses are on it. (In a lower
        // one they move, and the second press is on what has come under the pointer: the next test.)
        await page.setViewportSize({ width: 1280, height: 1080 });
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
        for (const button of [lookAndSound(page), more]) {
            const name = (await button.getAttribute('aria-label'))!;
            expect(await pressTwice(page, 'mouse', button)).toEqual([name, name]);
            await expect(button, name).toHaveAttribute('aria-expanded', 'true');
        }
        await expect(field(page, 'Name')).toBeVisible();
        await expect(page.getByRole('menuitem')).toHaveCount(4);
    });

    test('the second press of a double press does nothing to what has come under the pointer since the first: Example shows no beat, "Settings" put away tries no tonic, Close opens no other part\'s settings, and New does not bring the piece back', async ({ page }) => {
        const lanes = 'The piece: every part, beat by beat', start = page.getByRole('button', { name: 'Example: see a song for several groups' });
        await page.setViewportSize({ width: 768, height: 1024 });
        await open(page);
        await api(page, 'fixture');
        expect(await pressTwice(page, 'mouse', start)).toEqual(['Example: see a song for several groups', lanes]);
        await expect(heads(page)).toHaveCount(4);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        const before = await piece(page);
        // (In this window the upper left of "Settings", as it stands with them open, is where the Try button comes.)
        await page.setViewportSize({ width: 701, height: 900 });
        await headOf(page, 'Fruit').click();
        await openMore(page);
        expect(await pressTwice(page, 'mouse', lookAndSound(page), { across: 0.2, down: 0.3 })).toEqual(['Settings: name, look and sound', 'Try "Bells" in G']);
        await expect(lookAndSound(page)).toHaveAttribute('aria-expanded', 'false');
        expect(await piece(page)).toEqual(before);
        await page.setViewportSize(COMPUTER);
        await openMore(page);
        expect(await pressTwice(page, 'mouse', inspector(page).getByRole('button', { name: 'Close the settings of Fruit' }))).toEqual(['Close the settings of Fruit', lanes]);
        await expect(inspector(page)).toBeHidden();
        expect(await pressTwice(page, 'mouse', page.getByRole('button', { name: 'New piece: this one is put away' }), { across: 0.7 })).toEqual(['New piece: this one is put away', 'Undo']);
        await expect(start).toBeVisible();
        expect(await piece(page)).toBeNull();
    });

    test('a quick press that is meant is not passed over: a choice of a part\'s menu a quarter of a second after More, one button twice, two buttons beside each other, and the keys', async ({ page }) => {
        await open(page);
        await example(page);
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' }), choice = (name: string) => page.getByRole('menuitem', { name });
        await headOf(page, 'Tune').click();
        for (const lanes of [['Drum', 'Bells', 'Tune', 'Fruit'], ['Drum', 'Bells', 'Fruit', 'Tune']]) {
            expect(await pressTwice(page, 'mouse', more, { then: choice('Move down'), apart: 250, counted: false })).toEqual(['More: move, copy or remove', 'Move down']);
            expect(await names(page)).toEqual(lanes);
        }
        await pressTwice(page, 'mouse', page.getByRole('button', { name: 'Undo', exact: true }));
        expect(await names(page), 'Undo twice: both moves are taken back').toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await larger.click();
        const once = (await zoomOf(page)).column;
        await page.getByRole('button', { name: 'Fit the whole piece in the window' }).click();
        await pressTwice(page, 'mouse', larger);
        expect((await zoomOf(page)).column, 'Larger twice').toBeGreaterThan(once);
        // On either side of the edge they share, nearer to each other than the two taps of a double tap may be.
        for (const beat of [1, 2, 3]) { await nextBeat(page).click(); await expect(beatLabel(page)).toHaveText(`Beat ${beat} of 8`); }
        const back = page.getByRole('button', { name: 'Back a beat' }), left = (await back.boundingBox())!, right = (await nextBeat(page).boundingBox())!;
        expect(await pressTwice(page, 'mouse', back, { across: 0.9, aside: Math.round(right.x + 4 - (left.x + left.width * 0.9)), counted: false })).toEqual(['Back a beat', 'Next beat']);
        await expect(beatLabel(page), 'back one, and on one').toHaveText('Beat 3 of 8');
        await more.focus();
        await page.keyboard.press('Enter');
        await expect(choice('Move up')).toBeFocused();
        await page.keyboard.press('Enter');
        expect(await names(page), 'More, and its first choice, by the keys').toEqual(['Tune', 'Drum', 'Bells', 'Fruit']);

        // And on a page where no mouse has been used, a tenth of a second apart: a key press is on no place of the window.
        await open(page, true);
        await headOf(page, 'Tune').focus();
        await page.keyboard.press('Enter');
        await more.focus();
        const browser = await page.context().newCDPSession(page), from = Date.now() / 1000, enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
        for (const at of [from, from + 0.1]) {
            await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter, timestamp: at });
            await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter, timestamp: at + 0.02 });
            await settled(page);
        }
        expect(await names(page), 'More, and its first choice that can be made, by the keys alone').toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
    });
});

test.describe('Ensemble: a small laptop', () => {
    test.use({ viewport: { width: 1024, height: 640 } });

    test('the lane of the part chosen stays clear of its settings as they grow, and of what is set once for the piece', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Fruit').click();
        /** How many pixels of the chosen lane lie under its settings, and whether its top is in the window. */
        const clear = async () => {
            await settled(page);
            const lane = await cell(page, 3, 0);
            const top = (await inspector(page).boundingBox())!.y;
            return { under: Math.round(lane.top + lane.height - top), inWindow: lane.top >= 0 && lane.top < 640 };
        };
        expect(await clear()).toMatchObject({ inWindow: true });
        expect((await clear()).under).toBeLessThanOrEqual(0);
        await openMore(page);
        expect((await clear()).under, 'pixels of the lane under its settings, with "Settings" open').toBeLessThanOrEqual(0);
        await openPiece(page);
        expect((await clear()).under, 'pixels of the lane under its settings, with the piece\'s settings open as well').toBeLessThanOrEqual(0);
        expect((await clear()).inWindow).toBe(true);
    });
});

test.describe('Ensemble: the piece\'s settings, opened with the page scrolled', () => {
    for (const [width, height] of [[1366, 650], [1280, 640], [1024, 640]] as const) {
        test(`on a laptop the toolbar stays where it is, Pause with it, and what is opened is in sight, by a press and by the page itself (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            const inSightWhole = async (when: string) => {
                for (const list of [countInList(page), steadyList(page), endsList(page)]) {
                    await expect(list, when).toBeInViewport({ ratio: 1 });
                    expect(await inSight(list), `${when}, with nothing over it`).toBeGreaterThanOrEqual(80);
                }
            };
            // The lowest lane's settings, which the page is scrolled for, and the piece playing.
            await headOf(page, 'Fruit').click();
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            await settled(page);
            expect(await page.evaluate(() => window.scrollY), 'the page is scrolled').toBeGreaterThan(80);
            let pause = await playButton(page).boundingBox();
            await pressAt(page, pieceMore(page));
            await settled(page);
            expect(await playButton(page).boundingBox(), 'Pause has not moved').toEqual(pause);
            await inSightWhole('opened by a press');
            await pressAt(page, pieceMore(page));
            await expect(endsList(page)).toBeHidden();
            expect(await playButton(page).boundingBox()).toEqual(pause);
            // Opened by the page, when an ending has come to be said.
            await everyOtherRepeats(page);
            await settled(page);
            pause = await playButton(page).boundingBox();
            await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
            await expect(told(page)).toContainText(WHERE_IT_ENDS);
            await settled(page);
            expect(await playButton(page).boundingBox(), 'nor as the page opens them').toEqual(pause);
            await inSightWhole('opened by the page');
        });
    }

    for (const [width, height, text] of [[768, 540, 16], [768, 700, 16], [900, 780, 16], [1024, 540, 16], [1366, 657, 20], [1280, 900, 24]] as const) {
        test(`in a lower window Pause stays in sight with the page scrolled, as the piece's settings open, and as a part is chosen, with that part's lane in sight as well (${width} x ${height}${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
            await expect(heads(page)).toHaveCount(8);
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            await page.evaluate(() => window.scrollTo(0, 300));
            await settled(page);
            expect(await page.evaluate(() => window.scrollY), 'the page is scrolled').toBeGreaterThan(150);
            await expect(playButton(page)).toBeInViewport({ ratio: 1 });
            const pause = await playButton(page).boundingBox(), lanes = await page.locator('.ens-timeline').boundingBox();
            for (const on of [true, false]) {
                await pressAt(page, pieceMore(page));
                await settled(page);
                await expect(endsList(page)).toBeVisible({ visible: on });
                if (on) for (const list of [countInList(page), steadyList(page), endsList(page)]) await expect(list).toBeInViewport({ ratio: 1 });
                expect(await playButton(page).boundingBox(), on ? 'opened' : 'put away').toEqual(pause);
                expect(await page.locator('.ens-timeline').boundingBox(), `${on ? 'opened' : 'put away'}: the lanes behind it`).toEqual(lanes);
            }
            const head = page.locator('.ens-head-pick').nth(5);
            await head.click();
            await settled(page);
            expect(await inSight(head), 'the lane of the part chosen').toBeGreaterThanOrEqual(80);
            expect(await inSight(playButton(page)), 'and Pause').toBeGreaterThanOrEqual(80);
            await page.keyboard.press('Escape');
            await expect(inspector(page)).toBeHidden();
            await expect(playButton(page)).toBeInViewport({ ratio: 1 });
        });
    }

    /** Whether the toolbar stays over the lanes as the page is scrolled, or goes with it. */
    const stays = (page: Page) => page.locator('.ens-controls').evaluate((el) => getComputedStyle(el).position !== 'static');

    // The part's own settings open as well, the toolbar, half of that part's lane and they may be more than the window holds.
    // How high they are is a matter of the window's width, and of the text's size, so it is measured.
    for (const [width, height, text, room] of [
        [768, 540, 16, false], [768, 560, 16, false], [768, 610, 16, true], [768, 700, 16, true], [900, 580, 16, true], [1024, 540, 16, true],
        [900, 600, 24, false], [1280, 560, 24, true], [1366, 657, 20, true],
    ] as const) {
        test(`where the window has not the room for the toolbar, half of a part's lane and all of its settings, it is the toolbar that goes with the page, until they are put away; where it has, Pause stays (${width} x ${height}${text === 16 ? '' : `, text of ${text} pixels`}: ${room ? 'it has' : 'it has not'})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            await example(page);
            await playButton(page).click();
            for (const part of ['Drum', 'Fruit']) {
                await headOf(page, part).click();
                await openMore(page);
                await settled(page);
                expect(await stays(page), `${part}'s settings`).toBe(room);
                expect(await inSight(headOf(page, part)), `${part}'s lane`).toBeGreaterThanOrEqual(room ? 40 : 80);
                for (const name of ['Name', 'Shown as', 'Sound']) expect(await inSight(field(page, name)), `${part}: ${name}`).toBeGreaterThanOrEqual(80);
                if (room) expect(await inSight(playButton(page)), `Pause, with ${part}'s settings open`).toBeGreaterThanOrEqual(80);
                await lookAndSound(page).click();
                await inspector(page).getByRole('button', { name: `Close the settings of ${part}` }).click();
                await settled(page);
                expect(await stays(page), 'put away').toBe(true);
                expect(await inSight(playButton(page)), 'Pause, once they are put away').toBeGreaterThanOrEqual(80);
            }
        });
    }

    test('with a part\'s settings open, the toolbar goes with the page as the window is made too low for it, and stays again as it is made higher, the part\'s lane in sight each time', async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 760 });
        await open(page);
        await example(page);
        await headOf(page, 'Fruit').click();
        await openMore(page);
        for (const [height, over] of [[760, true], [540, false], [760, true], [540, false]] as const) {
            await page.setViewportSize({ width: 768, height });
            await expect.poll(() => stays(page), `${height} high`).toBe(over);
            await settled(page);
            expect(await inSight(headOf(page, 'Fruit')), `the lane, ${height} high`).toBeGreaterThanOrEqual(80);
            if (over) expect(await inSight(playButton(page)), `Pause, ${height} high`).toBeGreaterThanOrEqual(80);
        }
    });

    test('with a part\'s settings open, a window of any height shows half of that part\'s lane at least, and Pause over it where the toolbar stays', async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 700 });
        await open(page);
        await example(page);
        await headOf(page, 'Fruit').click();
        await openMore(page);
        const lane = (await cell(page, 3, 0)).height, went: string[] = [];
        for (let height = 620; height >= 540; height -= 4) {
            await page.setViewportSize({ width: 768, height });
            await settled(page);
            const over = await stays(page);
            went.push(over ? 'stays' : 'goes');
            expect(await lanesInSight(page), `${height} high, and the toolbar ${went.at(-1)}`).toBeGreaterThanOrEqual(lane / 2 - 2);
            if (over) expect(await inSight(playButton(page)), `Pause, ${height} high`).toBeGreaterThanOrEqual(80);
        }
        expect(new Set(went).size, `in some it stays, and in others it goes: ${went.join(', ')}`).toBe(2);
    });

    test('and so it goes, and stays again, as the browser\'s text is made larger and small again with the page open', async ({ page }) => {
        const browser = await page.context().newCDPSession(page);
        await page.setViewportSize({ width: 900, height: 600 });
        await open(page);
        await example(page);
        await headOf(page, 'Fruit').click();
        await openMore(page);
        for (const [text, over] of [[16, true], [24, false], [16, true]] as const) {
            await browser.send('Page.setFontSizes', { fontSizes: { standard: text } });
            await expect.poll(() => stays(page), `text of ${text} pixels`).toBe(over);
            await settled(page);
            expect(await inSight(headOf(page, 'Fruit')), `the lane, in text of ${text} pixels`).toBeGreaterThanOrEqual(over ? 40 : 80);
        }
    });

    // What is told of the ending says where it is set, and that is opened, where there is room for it: not where it would send Pause away.
    // (While a piece plays the page is shown again and again: what it was slow to show is seen where nothing plays.)
    for (const [height, opens, plays] of [[595, false, true], [595, false, false], [700, true, true]] as const) {
        test(`where the piece ends is opened by the page itself only where the toolbar has the room to stay with it (768 x ${height}: ${opens ? 'it has' : 'it has not'}${plays ? '' : ', the piece not playing'})`, async ({ page }) => {
            await page.setViewportSize({ width: 768, height });
            await open(page);
            await example(page);
            if (plays) await playButton(page).click();
            await everyOtherRepeats(page);
            await field(page, 'Repeat: when its music ends').focus();
            await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
            await expect(told(page)).toContainText(WHERE_IT_ENDS);
            await settled(page);
            await expect(endsList(page)).toBeVisible({ visible: opens });
            await expect(pieceMore(page)).toHaveAttribute('aria-expanded', String(opens));
            expect(await inSight(playButton(page)), plays ? 'Pause' : 'Play').toBeGreaterThanOrEqual(80);
            expect(await inSight(told(page)), 'what is told').toBeGreaterThanOrEqual(80);
            await expect(field(page, 'Repeat: when its music ends')).toBeFocused();
        });
    }

    test('the piece\'s lists stay open where it was the teacher who opened them, though what is told of the ending takes the room that the toolbar had to stay (768 x 604)', async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 604 });
        await open(page);
        await example(page);
        await everyOtherRepeats(page);
        await openPiece(page);
        expect(await stays(page), 'as they are opened').toBe(true);
        await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toContainText(WHERE_IT_ENDS);
        await settled(page);
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
        await expect(endsList(page)).toBeVisible();
        expect(await stays(page), 'once it is told').toBe(false);
    });

    // With a part's settings open the toolbar goes with the page in these, and the button that is pressed is on it, beside Play.
    // The page is put where the button can be pressed from: at its top, and with the button at the window's own top, whole and
    // half out of it.
    for (const [width, height, text] of [[768, 540, 16], [768, 700, 16], [900, 780, 16], [1024, 540, 16], [1366, 657, 20], [1280, 900, 24], [844, 390, 16]] as const) {
        test(`with a part's settings open in a lower window, the piece's "Settings" and Play are in sight once its three lists have opened, and once they have been put away, wherever the page was (${width} x ${height}${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            await example(page);
            for (const part of ['Drum', 'Fruit']) {
                await headOf(page, part).click();
                for (const top of [height, 8, -24]) {
                    for (const on of [true, false]) {
                        const when = `${part}'s settings, ${top === height ? 'the page at its top' : `the button ${top} from the window's top`}, ${on ? 'opened' : 'put away'}`;
                        await pieceMore(page).evaluate((button, y) => window.scrollBy(0, button.getBoundingClientRect().top - y), top);
                        await settled(page);
                        const stayed = await stays(page);
                        await pressAt(page, pieceMore(page));
                        await expect(pieceMore(page), when).toHaveAttribute('aria-expanded', String(on));
                        await settled(page);
                        for (const button of [pieceMore(page), playButton(page)]) expect(await inSight(button), `${when}: ${await button.textContent()}`).toBeGreaterThanOrEqual(80);
                        if (on) for (const list of [countInList(page), steadyList(page), endsList(page)]) expect(await inSight(list), `${when}: its lists`).toBeGreaterThanOrEqual(80);
                        // With the lists put away the toolbar may have the room to stay again: it does not come down over the lane whose settings are open.
                        if (!stayed && await stays(page)) expect(await inSight(headOf(page, part)), `${when}: ${part}'s lane, now that the toolbar stays`).toBeGreaterThanOrEqual(60);
                    }
                }
            }
        });
    }

    // (The top of Play is out of it: the three do not fit.)
    test('in a window too low for the toolbar, its lists and a part\'s settings together, what has been opened is in sight, and "Settings" (768 x 505)', async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 505 });
        await open(page);
        await example(page);
        await headOf(page, 'Tune').click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await settled(page);
        await pressAt(page, pieceMore(page));
        await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
        await settled(page);
        for (const list of [countInList(page), steadyList(page), endsList(page)]) expect(await inSight(list), 'its lists').toBeGreaterThanOrEqual(80);
        expect(await inSight(pieceMore(page)), 'Settings').toBeGreaterThanOrEqual(80);
    });

    // What a phone on its side has not the room for is a matter of the window, and not of the text: with larger text in these
    // the settings stay at the foot of the window, and do not go to the foot of the page, where the first lane is out of sight.
    for (const [width, height, text] of [[1024, 640, 24], [1280, 720, 24], [1024, 768, 32]] as const) {
        test(`in larger text the lane whose settings are opened is in sight over them (${width} x ${height}, text of ${text} pixels)`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            await example(page);
            for (const lane of [0, 3]) {
                const head = page.locator('.ens-head-pick').nth(lane);
                await head.click();
                await settled(page);
                await expect(inspector(page), `the settings of lane ${lane + 1}`).toBeInViewport({ ratio: 1 });
                expect(await inSight(head), `lane ${lane + 1}`).toBeGreaterThanOrEqual(80);
                await page.keyboard.press('Escape');
                await expect(inspector(page)).toBeHidden();
            }
        });
    }

    for (const [width, height, parts] of [[390, 844, 4], [393, 852, 4], [360, 640, 2], [375, 667, 2], [320, 568, 2]] as const) {
        test(`on a phone what the press opens is brought into sight (${width} x ${height}, ${parts} parts)`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            if (parts === 4) await example(page); else await bring(page, TWO_NOTES, TWO_NOTES);
            await expect(heads(page)).toHaveCount(parts);
            await page.evaluate(() => window.scrollTo(0, 0));
            await pieceMore(page).click();
            await settled(page);
            for (const list of [countInList(page), steadyList(page), endsList(page)]) {
                await expect(list).toBeInViewport({ ratio: 1 });
                expect(await inSight(list), 'with nothing over it').toBeGreaterThanOrEqual(80);
            }
        });
    }

    test('on a phone with a part\'s settings open, the piece\'s "Settings" brings its three lists into sight over them, and stays in sight itself as it puts them away', async ({ page }) => {
        await open(page);
        await example(page);
        for (const [width, height] of [[390, 844], [360, 640]] as const) {
            await page.setViewportSize({ width, height });
            await headOf(page, 'Drum').click();
            // In sight over the part's settings, which lie over the foot of the window.
            await pieceMore(page).evaluate((button) => window.scrollBy(0, button.getBoundingClientRect().top - 100));
            await settled(page);
            await pressAt(page, pieceMore(page));
            await settled(page);
            for (const list of [countInList(page), steadyList(page), endsList(page)]) expect(await inSight(list), `${width} x ${height}: its lists`).toBeGreaterThanOrEqual(80);
            await pressAt(page, pieceMore(page));
            await settled(page);
            await expect(countInList(page)).toBeHidden();
            expect(await inSight(pieceMore(page)), `${width} x ${height}: to be pressed again`).toBeGreaterThanOrEqual(80);
            await headOf(page, 'Drum').click();
            await expect(inspector(page)).toBeHidden();
        }
    });

    // (On the smaller one the part's settings are scrolled to what is told: it comes under them all.)
    for (const [width, height] of [[390, 844], [360, 640]] as const) {
        test(`on a phone, doing what is told of the ending shows it: it is told in sight, and the page has not opened it already, out of sight, for the press to shut (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            await everyOtherRepeats(page);
            await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
            await expect(told(page)).toContainText(WHERE_IT_ENDS);
            await settled(page);
            expect(await inSight(told(page)), 'what is told').toBeGreaterThanOrEqual(80);
            await inspector(page).getByRole('button', { name: 'Close the settings of Bells' }).click();
            await pieceMore(page).click();
            await expect(pieceMore(page)).toHaveAttribute('aria-expanded', 'true');
            await expect(endsList(page)).toBeInViewport({ ratio: 1 });
        });
    }
});

test.describe('Ensemble: a window turned on its side', () => {
    for (const [from, to, parts] of [[[390, 844], [844, 390], 4], [[390, 844], [844, 390], 8], [[844, 390], [390, 844], 8], [[768, 1024], [1024, 768], 8], [[820, 1180], [1180, 820], 8]] as const) {
        test(`what is being changed is brought back into sight (${from.join(' x ')} to ${to.join(' x ')}, ${parts} parts)`, async ({ page }) => {
            await page.setViewportSize({ width: from[0], height: from[1] });
            await open(page);
            if (parts === 4) await example(page); else await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
            await expect(heads(page)).toHaveCount(parts);
            const head = page.locator('.ens-head-pick').nth(parts - 2), close = inspector(page).getByRole('button', { name: /^Close the settings of / });
            await head.click();
            await settled(page);
            await page.setViewportSize({ width: to[0], height: to[1] });
            // On a phone held sideways there is room for one of the two: the settings, which come after the lanes there.
            const low = to[1] < 500;
            await expect.poll(() => inSight(close), 'its settings, by their way out').toBeGreaterThanOrEqual(80);
            if (!low) await expect.poll(() => inSight(head), 'its lane, clear of the settings and the toolbar').toBe(100);
        });
    }
});

test.describe('Ensemble: a phone\'s address bar', () => {
    test('coming or going, it moves nothing: only a window that has another width brings the part chosen back into sight', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 664 });
        await open(page);
        await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
        await expect(heads(page)).toHaveCount(8);
        await page.locator('.ens-head-pick').first().click();
        await page.evaluate(() => window.scrollTo(0, 500));
        await settled(page);
        const where = await page.evaluate(() => window.scrollY);
        expect(where, 'the page is scrolled, and the lane chosen is out of sight').toBeGreaterThan(350);
        for (const height of [720, 664]) {
            await page.setViewportSize({ width: 390, height });
            await settled(page);
            await settled(page);
            expect(await page.evaluate(() => window.scrollY), `${height} high`).toBe(where);
        }
        await page.setViewportSize({ width: 412, height: 664 });
        await expect.poll(() => inSight(page.locator('.ens-head-pick').first())).toBeGreaterThanOrEqual(80);
    });
});

test.describe('Ensemble: a part\'s settings on small phones', () => {
    test('why a step was refused, told in a part\'s settings, does not put its lane under them', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await settled(page);
        expect(await inSight(headOf(page, 'Bells'))).toBe(100);
        await type(page, 'beat', '9');
        await expect(told(page)).toBeInViewport({ ratio: 1 });
        await settled(page);
        expect(await inSight(headOf(page, 'Bells')), 'with the reason told').toBe(100);
    });

    for (const [width, height] of [[390, 844], [360, 640]] as const) {
        test(`a long name makes nothing wider than the phone, and the settings open whole on it; nor does the name of a file (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            const wider = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            await headOf(page, 'Bells').click();
            await openMore(page);
            // Of words, and as a file is often named, which is what a part is called until it is given a name: with nowhere for
            // a line to be broken.
            for (const name of ['Year four violins and cellos with the second glockenspiels A', 'Year_4_glockenspiels_second_part_winter_concert_corrected_v2']) {
                await type(page, 'Name', name);
                const offered = page.locator('.ens-try').filter({ hasText: name });
                await expect(offered, 'it is in what may be tried').toBeVisible();
                expect(await wider(), name).toBeLessThanOrEqual(0);
                const [at, words] = await offered.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = el.getBoundingClientRect(), t = r.getBoundingClientRect(); return [[b.left, b.right], [t.left, t.right]]; });
                expect(at[1], `${name}: what may be tried is inside the window`).toBeLessThanOrEqual(width);
                expect(words[0], `${name}: and its words inside it`).toBeGreaterThanOrEqual(at[0]);
                expect(words[1], `${name}: and its words inside it`).toBeLessThanOrEqual(at[1]);
            }
            const sheet = (await inspector(page).boundingBox())!;
            expect([sheet.x, Math.round(sheet.y + sheet.height)], 'the sheet is at the foot of the window').toEqual([0, height]);
            await page.keyboard.press('Escape');
            // A file as this app names one: with nowhere for a line to be broken.
            await bring(page, { ...TWO_NOTES, name: 'Year_4_glockenspiels_winter_concert_project.json' });
            await expect(heads(page)).toHaveCount(5);
            await heads(page).last().locator('.ens-head-pick').click();
            await openMore(page);
            await expect(fromFile(page)).toContainText('Year_4_glockenspiels_winter_concert_project.json');
            expect(await inspector(page).evaluate((el) => el.scrollWidth - el.clientWidth), 'the file it came from').toBeLessThanOrEqual(0);
            await page.keyboard.press('Escape');
            await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: 'Year_4_glockenspiels_winter_concert_project.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a board.') }]);
            await expect(told(page)).toContainText('Year_4_glockenspiels_winter_concert_project.txt');
            expect(await wider(), 'a file that was not taken').toBeLessThanOrEqual(0);
        });
    }

    for (const [width, height] of [[390, 844], [393, 852], [360, 640]] as const) {
        test(`with a part's settings open as far as they go, the last control of the page can be scrolled clear of them (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            await headOf(page, 'Tune').click();
            await openMore(page);
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await settled(page);
            expect(await inSight(page.locator('.ens-try').last())).toBe(100);
        });
    }

    // (Two pictures of it at each place that the sheet can be scrolled to: with the rest of the sheet under it, and without. The ring
    // round a list at the sheet's side reaches further out than anything else that goes under it.)
    for (const [width, height, text] of [[320, 568, 16], [360, 640, 24]] as const) {
        test(`on a phone held upright, what can be done with a part stays the same at the top of its settings as the rest of them are scrolled: nothing is seen over it, through it or beside it (${width} x ${height}${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            await example(page);
            await headOf(page, 'Bells').click();
            await openMore(page);
            const sheet = inspector(page), bar = page.locator('.ens-insp-do'), list = field(page, 'Repeat: when its music ends');
            await field(page, 'beat').click();
            await page.keyboard.press('Tab');
            await expect(list).toBeFocused();
            expect(Math.abs((await bar.getByRole('button').first().boundingBox())!.x - (await list.boundingBox())!.x), 'pixels that its first button is out of line with what is under it').toBeLessThanOrEqual(2);
            const rest = (opacity: string) => sheet.evaluate((el, to) => {
                const kept = el.querySelector('.ens-insp-do')!;
                for (const e of el.querySelectorAll<HTMLElement>('*')) if (!e.contains(kept) && !kept.contains(e)) e.style.opacity = to;
            }, opacity);
            const most = await sheet.evaluate((el) => el.scrollHeight - el.clientHeight);
            let top = 0, places = 0, under = 0;
            for (let to = most; to > 0; to -= 12) {
                await sheet.evaluate((el, y) => { el.scrollTop = y; }, to);
                await settled(page);
                const at = (await bar.boundingBox())!, from = await sheet.evaluate((el) => { const box = el.getBoundingClientRect(); return { x: box.left, y: Math.ceil(box.top + el.clientTop), width: box.width }; });
                // Further up the sheet it is where it is laid, under the part's name.
                if (places === 0) top = at.y; else if (at.y > top + 0.5) break;
                // From the sheet's own top to the foot of it. (Not the sheet's round corners, whose edge is a blend of whatever meets there.)
                const deep = Math.floor(at.y + at.height) - from.y, clips = [{ ...from, x: from.x + 20, width: from.width - 40, height: deep }, { ...from, y: from.y + 20, height: deep - 20 }];
                const drawn = async () => { const seen: string[] = []; for (const clip of clips) seen.push((await page.screenshot({ clip, animations: 'disabled' })).toString('base64')); return seen; };
                const asItIs = await drawn();
                await rest('0');
                expect((await drawn()).map((picture, n) => picture === asItIs[n]), `the same with nothing under it, scrolled to ${to} of ${most}`).toEqual([true, true]);
                await rest('');
                places++;
                if ((await list.boundingBox())!.y < at.y + at.height - 20) under++;
            }
            expect(places, 'places it was looked at in').toBeGreaterThanOrEqual(5);
            expect(under, 'of those with the list under it, or part of it').toBeGreaterThanOrEqual(1);
        });
    }

    for (const [text, sizes] of [[16, [[320, 568], [360, 640], [390, 664], [640, 360], [667, 375], [844, 390]]], [24, [[390, 844], [375, 667], [844, 390], [740, 360]]]] as const) {
        test(`on a phone, a part's "Settings" brings what it opens into sight: its name, how it is shown and what plays it (${sizes.map((size) => size.join(' x ')).join(', ')}${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            await textOf(page, text);
            for (const [width, height] of sizes) {
                await page.setViewportSize({ width, height });
                await open(page);
                await example(page);
                for (const part of ['Drum', 'Bells']) {
                    await headOf(page, part).click();
                    await lookAndSound(page).click();
                    await settled(page);
                    for (const name of ['Name', 'Shown as', 'Sound']) expect(await inSight(field(page, name)), `${part}: ${name}, ${width} x ${height}`).toBeGreaterThanOrEqual(80);
                    // On a phone held upright, with the way to put them away, and to close the sheet, over them; and so wherever the sheet is.
                    if (height > width) for (const to of ['there', 'its foot', 'its top']) {
                        if (to !== 'there') { await inspector(page).evaluate((sheet, foot) => { sheet.scrollTop = foot ? sheet.scrollHeight : 0; }, to === 'its foot'); await settled(page); }
                        for (const button of [lookAndSound(page), inspector(page).getByRole('button', { name: `Close the settings of ${part}` })]) expect(await inSight(button), `${part}: ${await button.textContent()}, the sheet at ${to}, ${width} x ${height}`).toBeGreaterThanOrEqual(80);
                    }
                    // Put away, for the next part to open them again.
                    await lookAndSound(page).click();
                    await expect(field(page, 'Name')).toHaveCount(0);
                }
            }
        });
    }

    for (const width of [320, 375, 390, 400, 430]) {
        test(`${width} wide: the bar and the beat a part comes in on are inside the sheet, and over no other control`, async ({ page }) => {
            await page.setViewportSize({ width, height: 700 });
            await open(page);
            await example(page);
            await headOf(page, 'Bells').click();
            const box = async (target: Locator) => (await target.boundingBox())!;
            const entry = await box(page.locator('.ens-entry')), bar = await box(field(page, 'bar')), beat = await box(field(page, 'beat')), when = await box(field(page, 'Repeat: when its music ends'));
            // Both boxes are inside their own field, and the field is inside the sheet.
            expect(beat.x + beat.width).toBeLessThanOrEqual(entry.x + entry.width + 0.5);
            expect(entry.x + entry.width).toBeLessThanOrEqual(width - 8);
            // Neither lies over the list that follows them: beside it, or on a line above it.
            const over = (a: typeof bar, b: typeof bar) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
            expect(over(beat, when)).toBe(false);
            expect(over(bar, when)).toBe(false);
            // Each is a finger wide and tall, and wide enough for three figures.
            for (const b of [bar, beat]) { expect(b.height).toBeGreaterThanOrEqual(44); expect(b.width).toBeGreaterThanOrEqual(44); expect(b.width).toBeLessThanOrEqual(100); }
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        });
    }
});

/** The browser's own text at another size, as a teacher sets it there. (Not the page's: only this one moves what a rule of the page's calls 57em.) */
async function textOf(page: Page, size: number): Promise<void> {
    if (size === 16) return;
    await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: size } });
    await page.goto('about:blank');
    expect(await page.evaluate((px) => [matchMedia(`(min-width: ${innerWidth / px}em)`).matches, matchMedia(`(min-width: ${innerWidth / px + 0.1}em)`).matches], size), 'the browser has taken the size').toEqual([true, false]);
}

/** How much of something is in sight, of 100: in the window, with nothing over it. Read at 25 places across it. */
const inSight = (target: Locator): Promise<number> => target.evaluate((el) => {
    const r = el.getBoundingClientRect(), at = [0.06, 0.28, 0.5, 0.72, 0.94];
    let seen = 0;
    for (const x of at) for (const y of at) { const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (top && (el === top || el.contains(top))) seen++; }
    return seen * 4;
});

/** How much of the lanes' height is in sight, in pixels: down the middle of them. */
const lanesInSight = (page: Page): Promise<number> => page.locator('.ens-scroll').evaluate((el) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2;
    let seen = 0;
    for (let y = Math.max(0, Math.ceil(r.top)); y < Math.min(innerHeight, r.bottom); y++) { const top = document.elementFromPoint(x, y); if (top && el.contains(top)) seen++; }
    return seen;
});

/** A board of two notes on bells, for a page with many parts on it. */
const TWO_NOTES = cardBoard('My Pitch board.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' });

/**
 * Two presses, or as many `times` as are asked, one after the other, at one place on a control (`across` and `down` it):
 * every second one a few pixels `aside`, or on another control (`then`, and so far across that: `there`), where that is
 * asked; the control is brought into the window first, or pressed where it is (`asItIs`). Each is given the time it was made at, which is what the browser
 * and the page go by, so they are `apart` by so many thousandths of a second however slow the machine is. A finger's taps
 * are counted by the browser itself, and the mouse's presses by the computer: those after the first are said to be of one
 * press with it, or not (`counted`). What each of them fell on is handed back (a box and a list by the words beside them,
 * and those words as "words: …"), once the time they were given is well past: a press that came next would otherwise be
 * taken for one more.
 */
async function pressTwice(page: Page, by: 'finger' | 'mouse', target: Locator, { across = 0.5, down = 0.5, aside = 0, then, there = across, apart = 150, counted = true, asItIs = false, times = 2 }: { across?: number; down?: number; aside?: number; then?: Locator; there?: number; apart?: number; counted?: boolean; asItIs?: boolean; times?: number } = {}): Promise<string[]> {
    const browser = await page.context().newCDPSession(page);
    const placeOn = async (on: Locator, far = across) => { const box = (await on.boundingBox())!; return { x: Math.round(box.x + box.width * far), y: Math.round(box.y + box.height * down) }; };
    const from = Date.now() / 1000, fellOn: string[] = [];
    if (!asItIs) await target.scrollIntoViewIfNeeded();
    let place = await placeOn(target);
    for (let nth = 0; nth < times; nth++) {
        if (nth > 0) place = then ? await (nth % 2 === 1 ? placeOn(then, there) : placeOn(target)) : { x: place.x + (nth % 2 === 1 ? aside : -aside), y: place.y };
        fellOn.push(await page.evaluate(({ x, y }) => {
            const on = document.elementFromPoint(x, y)?.closest('button, a, input, select, canvas, label');
            if (!on) return 'nothing';
            const words = (on instanceof HTMLInputElement || on instanceof HTMLSelectElement ? on.labels?.[0] : on)?.textContent!.trim();
            return on.getAttribute('aria-label') ?? (on instanceof HTMLLabelElement ? `words: ${words}` : words || on.tagName.toLowerCase());
        }, place));
        const at = from + nth * apart / 1000, up = at + 0.04;
        if (by === 'finger') {
            await browser.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [place], timestamp: at });
            await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: up });
        } else {
            const press = { ...place, button: 'left', clickCount: counted ? nth + 1 : 1 } as const;
            await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...press, timestamp: at });
            await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...press, timestamp: up });
        }
        await settled(page);
    }
    await browser.detach();
    await expect.poll(() => Date.now() / 1000, { message: 'the presses are over', intervals: [50] }).toBeGreaterThan(from + (times - 1) * apart / 1000 + 0.5);
    return fellOn;
}

test.describe('Ensemble: by a finger, on a phone', () => {
    test.use({ hasTouch: true });

    // Were the page's height to change as Play is pressed, or the words beside it to go on to another line, Play would move
    // from under the finger, and the second of two taps would open a part's settings with the piece playing on.
    for (const [width, height, what] of [[375, 667, 'the example'], [390, 844, 'a piece of 16 beats']] as const) {
        test(`Play stays under the finger as it becomes Pause: a later tap in the same place pauses the piece, a double one plays it, neither opens anything, and so it is when the piece has been come back to (${what}, ${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            if (what === 'the example') await example(page);
            else {
                await bring(page, cardBoard('long.json', 'syllables', Array.from({ length: 16 }, () => ['ta'] as const)), TWO_NOTES);
                await expect(heads(page)).toHaveCount(2);
            }
            for (const when of ['made here', 'come back to']) {
                if (when === 'come back to') { await open(page, true); await expect(heads(page)).toHaveCount(what === 'the example' ? 4 : 2); }
                await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
                await settled(page);
                const box = (await playButton(page).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
                await page.touchscreen.tap(x, y);
                await expect(beatLabel(page), `${when}: counted in`).toContainText('Count-in');
                expect(await playButton(page).boundingBox(), `${when}: Play, which is Pause now, has not moved`).toEqual(box);
                // (Sooner, it would be the second of a double tap, which is one press.)
                await page.waitForTimeout(700);
                await page.touchscreen.tap(x, y);
                await expect(playButton(page), `${when}: paused`).toHaveText('Play');
                await expect(inspector(page), `${when}: no part's settings opened`).toBeHidden();
                expect(await playButton(page).boundingBox(), `${when}: and it is where it was`).toEqual(box);
                await page.waitForTimeout(700);
                expect(await pressTwice(page, 'finger', playButton(page), { asItIs: true }), `${when}: both of two quick taps are on it`).toEqual(['Play', 'Pause']);
                await expect(playButton(page), `${when}: and it plays`).toHaveText('Pause');
                await expect(inspector(page), `${when}: no part's settings opened by them`).toBeHidden();
                await page.touchscreen.tap(x, y);
                await expect(playButton(page), `${when}: paused again`).toHaveText('Play');
            }
        });
    }

    test('what Add tells is told where Add is, in sight at the top of the page and not under the lanes: the piece is full, or the file is not a board', async ({ page }) => {
        const inWindow = async (words: string) => {
            await expect(told(page)).toHaveText(words);
            await expect(told(page)).toBeInViewport({ ratio: 1 });
            expect(await inSight(told(page)), 'nothing over it').toBeGreaterThanOrEqual(80);
            expect((await told(page).boundingBox())!.y, 'over the lanes').toBeLessThan((await page.locator('.ens-timeline').boundingBox())!.y);
        };
        await page.setViewportSize({ width: 375, height: 667 });
        await open(page);
        await bring(page, TWO_NOTES, TWO_NOTES);
        await expect(heads(page)).toHaveCount(2);
        await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a board.') }]);
        await inWindow('"notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        await page.setViewportSize({ width: 390, height: 844 });
        await bring(page, ...Array.from({ length: 6 }, () => TWO_NOTES));
        await expect(heads(page)).toHaveCount(8);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByRole('button', { name: 'Add a board' }).tap({ force: true });
        await inWindow('This page takes up to 8 parts in a piece. Take one out to add another.');
    });

    test('what is told is brought into sight from wherever the page was: a file dropped at the foot of a long piece, and the piece saved there by the keys', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 667 });
        await open(page);
        await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
        await expect(heads(page)).toHaveCount(8);
        /** At the foot of the page, with the place under the bar where both are told far out of the window. */
        const toTheFoot = async () => {
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await settled(page);
            expect(await page.locator('.ens-bar').evaluate((bar) => bar.getBoundingClientRect().bottom), 'the bar is out of sight').toBeLessThan(0);
        };
        await toTheFoot();
        await page.evaluate(() => {
            const data = new DataTransfer();
            data.items.add(new File(['Not a board.'], 'notes.txt', { type: 'text/plain' }));
            document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
        });
        await expect(told(page)).toHaveText('"notes.txt" was not added: this page takes up to 8 parts in a piece.');
        await expect(told(page), 'why the file was not taken').toBeInViewport({ ratio: 1 });
        await toTheFoot();
        const saved = page.waitForEvent('download');
        await page.keyboard.press('Control+s');
        await saved;
        await expect(told(page)).toContainText('Saved in this device\'s downloads as');
        await expect(told(page), 'what the piece was saved as').toBeInViewport({ ratio: 1 });
    });

    // What a tap opens, moves or puts away brings something else under the finger, and the second tap falls on that.
    test('the second tap of a double tap does nothing to what has come under the finger since the first: on More, "Settings", Close and Down, on a lane\'s head, and on Remove', async ({ page }) => {
        const title = inspector(page).getByRole('heading', { level: 2 }), choice = (name: string) => page.getByRole('menuitem', { name });
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' }), close = inspector(page).getByRole('button', { name: /^Close the settings of / });
        const settings = 'Settings: name, look and sound', fruit = 'Fruit: Fruit characters, 4 beats. Settings', opens = 'More: move, copy or remove';
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page);
        await example(page);
        await headOf(page, 'Tune').tap();
        expect(await pressTwice(page, 'finger', more, { across: 0.1 })).toEqual([opens, 'Move down']);
        await expect(choice('Move down'), 'the menu is open').toBeVisible();
        expect(await names(page), 'and no lane has moved').toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await title.tap();
        await expect(page.getByRole('menuitem')).toHaveCount(0);
        // A third, meant for the same: slowly enough that it is not within the time of the first.
        expect(await pressTwice(page, 'finger', more, { across: 0.1, times: 3, apart: 260 })).toEqual([opens, 'Move down', 'Move down']);
        await expect(choice('Move down'), 'the menu is open').toBeVisible();
        expect(await names(page), 'nor by the third of three').toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await openMore(page);
        expect(await pressTwice(page, 'finger', lookAndSound(page))).toEqual([settings, fruit]);
        await expect(lookAndSound(page), 'put away').toHaveAttribute('aria-expanded', 'false');
        await expect(title, 'and the settings are still those of the same part').toHaveText('Tune');
        // (A finger does not come down twice on quite the same place.)
        expect(await pressTwice(page, 'finger', close, { aside: -18 })).toEqual(['Close the settings of Tune', 'Next beat']);
        await expect(inspector(page), 'closed').toBeHidden();
        await expect(beatLabel(page), 'and the beat on show is the one it was').toHaveText('Before beat 1 of 8');
        await page.evaluate(() => window.scrollTo(0, 0));
        // (Edit would leave the page.)
        expect(await pressTwice(page, 'finger', headOf(page, 'Fruit'), { across: 0.3 })).toEqual([fruit, 'Edit "Fruit" in Rhythm']);
        await expect(page).toHaveURL(/\/ensemble\/$/);
        await expect(title).toHaveText('Fruit');
        await expect(lookAndSound(page), 'only what a rehearsal changes').toHaveAttribute('aria-expanded', 'false');
        await headOf(page, 'Tune').tap();
        // (Opened by a key: "Move down" lies where More was, and a tap there straight after a tap on More would be one with it.)
        await more.press('Enter');
        expect(await pressTwice(page, 'finger', choice('Move down'))).toEqual(['Move down', opens]);
        expect(await names(page), 'down one lane').toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        await expect(page.getByRole('menuitem'), 'and the menu is not open again').toHaveCount(0);
        await expect(title, 'with its settings open').toHaveText('Tune');
        // The only part of a piece: once it is out the page is empty, with a way to the boards of Notation where Remove was.
        await page.setViewportSize({ width: 375, height: 812 });
        await open(page);
        await bring(page, TWO_NOTES);
        await expect(heads(page)).toHaveCount(1);
        await page.locator('.ens-head-pick').tap();
        await more.tap();
        expect(await pressTwice(page, 'finger', choice('Remove'), { across: 0.2, down: 0.12 })).toEqual(['Remove', 'Notation: Create']);
        await example(page);
        await expect(page).toHaveURL(/\/ensemble\/$/);
    });

    test('the second tap of a double tap on Save shows no beat: on a phone on its side what is told of the file brings the lanes under the finger', async ({ page }) => {
        await page.setViewportSize({ width: 640, height: 360 });
        await open(page);
        await example(page);
        await headOf(page, 'Drum').tap();
        const save = page.getByRole('button', { name: 'Save the piece as a file' });
        await page.evaluate(() => window.scrollTo(0, 0));
        await settled(page);
        // (Between the two the page itself presses the link to the file, which is no hand's press.)
        expect(await pressTwice(page, 'finger', save, { asItIs: true })).toEqual(['Save the piece as a file', 'The piece: every part, beat by beat']);
        await expect(told(page)).toContainText('Saved in this device\'s downloads as');
        await expect(beatLabel(page), 'the lanes have not taken it').toHaveText('Before beat 1 of 8');
        await expect(inspector(page).getByRole('heading', { level: 2 }), 'and the part whose settings are open is the one it was').toHaveText('Drum');
    });

    // A list opens as the press goes down, and a box takes the focus then, which brings a phone's keyboard up.
    test('the second press of a double press opens no list, and gives no box the focus: what was pressed first keeps it', async ({ page }) => {
        const pieceIt = pieceMore(page), own = lookAndSound(page);
        for (const [by, [width, height], part, press, second, place] of [
            ['finger', [360, 640], null, headOf(page, 'Bells'), 'bar', { across: 0.85 }],
            ['finger', [360, 640], null, headOf(page, 'Bells'), 'words: bar', { across: 0.15 }],
            ['finger', [390, 844], null, pieceIt, 'The piece ends', {}],
            ['finger', [390, 844], 'Tune', own, 'Repeat: when its music ends', { down: 0.8 }],
            ['finger', [390, 844], 'Tune', own, 'words: Repeat', { across: 0.1, down: 0.1 }],
            ['mouse', [1280, 800], 'Tune', own, 'How loud', {}],
            ['mouse', [768, 1024], 'Tune', own, 'Listen to', {}],
        ] as const) await test.step(`${by}, ${width} x ${height}, on to ${second}`, async () => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            if (part) await headOf(page, part).click();
            await page.evaluate(() => { (window as unknown as { given: string[] }).given = []; document.addEventListener('focusin', (e) => (window as unknown as { given: string[] }).given.push((e.target as Element).tagName)); });
            const fell = await pressTwice(page, by, press, place);
            expect(fell[1], 'what has come under it').toBe(second);
            expect(await page.evaluate(() => (window as unknown as { given: string[] }).given.filter((tag) => tag !== 'BUTTON')), 'the focus has been on no list and no box').toEqual([]);
            await expect(press).toBeFocused();
        });
    });

    test('two presses in one place are a double press where the browser counts them as a pair, and two taps where they are quick; after a pause, or in another place, the second is a press of its own, and so is the mouse\'s that is not counted', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page);
        await example(page);
        await headOf(page, 'Tune').tap();
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
        const down = ['Drum', 'Bells', 'Tune', 'Fruit'], up = ['Drum', 'Tune', 'Bells', 'Fruit'], further = ['Drum', 'Bells', 'Fruit', 'Tune'];
        // ("Move down" lies where More was. It is pressed near its left, and More near its right: less than a finger's width apart.)
        for (const [name, there, lanes] of [['Move down', 0.35, down], ['Move up', 0.5, up], ['Move down', 0.35, down]] as const) {
            expect(await pressTwice(page, 'finger', more, { across: 0.9, then: page.getByRole('menuitem', { name }), there, apart: 250 })).toEqual(['More: move, copy or remove', name]);
            expect(await names(page), `a quarter of a second after More, ${name}, and not in the same place`).toEqual(lanes);
        }
        // How many the browser has counted each press as, asked before the page is.
        await page.evaluate(() => window.addEventListener('click', (e) => { (window as any).__counted = e.detail; }, true));
        for (const [when, by, how, lanes] of [
            ['two taps, a quarter of a second apart', 'finger', { apart: 250 }, down],
            // (This browser counts no pair in taps so far apart, as another may count none at all.)
            ['two taps, a quarter of a second and most of a finger apart', 'finger', { apart: 250, aside: 23 }, down],
            // The third is as near in time to the second as that is to the first, and too long after the first to be one with it alone.
            ['three taps, to and fro, a quarter of a second and most of a finger apart', 'finger', { apart: 250, aside: 23, times: 3 }, down],
            // How quick the mouse's two presses have to be is set on the computer, by the person who presses.
            ['the mouse, and slowly, but counted as a pair', 'mouse', { apart: 450, counted: true }, down],
            ['two taps, with a pause between them', 'finger', { apart: 600 }, further],
            ['the mouse, and quickly, but not counted as a pair', 'mouse', { apart: 250, counted: false }, further],
        ] as const) await test.step(when, async () => {
            expect(await pressTwice(page, by, more, { across: 0.1, ...how })).toEqual(['More: move, copy or remove', 'Move down', 'Move down'].slice(0, 'times' in how ? how.times : 2));
            if ('aside' in how) expect(await page.evaluate(() => (window as any).__counted), 'the browser has counted no pair').toBe(1);
            expect(await names(page), 'the lanes').toEqual(lanes);
            if (lanes === further) await page.getByRole('button', { name: 'Undo', exact: true }).click();
            expect(await names(page), 'for the next').toEqual(down);
            // The menu is put away, where it is open still.
            await inspector(page).getByRole('heading', { level: 2 }).click();
            await expect(page.getByRole('menuitem')).toHaveCount(0);
        });
        // On one thing that opens with one press and shuts with the next, a lane's head and a lane: left open by the second, as
        // by one that the browser counts; and shut after a pause.
        const bells = headOf(page, 'Bells'), title = inspector(page).getByRole('heading', { level: 2 });
        for (const [lane, name, on] of [[bells, 'Bells: Your bells, 4 beats, waits until bar 2. Settings', { across: 0.8 }], [page.locator('.ens-canvas'), 'The piece: every part, beat by beat', { across: 0.5, down: 0.3 }]] as const) for (const [apart, left] of [[250, true], [600, false]] as const) await test.step(`two taps on ${name}, ${apart} thousandths of a second apart`, async () => {
            await page.keyboard.press('Escape');
            await expect(inspector(page)).toBeHidden();
            await page.evaluate(() => window.scrollTo(0, 0));
            const fell = await pressTwice(page, 'finger', lane, { ...on, apart, aside: -23 });
            expect(new Set(fell).size, `on one thing: ${fell.join(', ')}`).toBe(1);
            expect(await page.evaluate(() => (window as any).__counted), 'the browser has counted no pair').toBe(1);
            await expect(inspector(page)).toBeVisible({ visible: left });
            if (left) await expect(title).toHaveText('Bells');
        });
    });

    // The menu is laid in the sheet, which is lower without it, and Close and "Settings" are lower with the sheet.
    for (const [width, height, by] of [[375, 812, 'finger'], [390, 844, 'finger'], [430, 932, 'finger'], [640, 800, 'mouse']] as const) {
        test(`with a part's More open, one ${by === 'finger' ? 'tap' : 'press'} on Close closes, and one on "Settings" opens them: neither moves from under the ${by} while it is down (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            const browser = await page.context().newCDPSession(page), more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
            const close = inspector(page).getByRole('button', { name: 'Close the settings of Tune' });
            for (const button of [lookAndSound(page), close]) {
                if (await inspector(page).isHidden()) await headOf(page, 'Tune').tap();
                await more.tap();
                await expect(page.getByRole('menuitem')).toHaveCount(4);
                const box = (await button.boundingBox())!, place = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
                if (by === 'mouse') { await page.mouse.move(place.x, place.y); await page.mouse.down(); }
                else await browser.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [place] });
                await settled(page);
                expect(await button.boundingBox(), `with the ${by} down`).toEqual(box);
                if (by === 'mouse') await page.mouse.up();
                else await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                if (button === close) await expect(inspector(page)).toBeHidden();
                else {
                    await expect(button).toHaveAttribute('aria-expanded', 'true');
                    await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Tune');
                }
                await expect(page.getByRole('menuitem')).toHaveCount(0);
                await expect(playButton(page), 'the piece is not playing').toHaveText('Play');
            }
        });
    }

    // (More moves up under the finger as it opens, and on the larger phone its choices come to stand where it was.)
    test('a key pressed straight after a tap is a press of its own, though the browser says that it was where the tap was', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 480 });
        await open(page);
        await example(page);
        // (A key's press is said to be at the corner of the window: so the tap is there too, on a lane's head.)
        const head = headOf(page, 'Drum'), at = (await head.boundingBox())!;
        await page.evaluate((by) => window.scrollBy(0, by), at.y - 2);
        const now = (await head.boundingBox())!;
        await page.touchscreen.tap(now.x + 8, now.y + 8);
        await page.keyboard.press('Enter');
        expect(Math.hypot(now.x + 8, now.y + 8), 'pixels from the corner').toBeLessThan(32);
        await expect(inspector(page), 'opened, and shut again').toBeHidden();
        await expect(head).toHaveAttribute('aria-expanded', 'false');
    });

    test('a double tap on a part\'s More leaves its choices open and the part in its lane, though the second tap falls a little aside of the first: beside the button, or on one of them', async ({ page }) => {
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' });
        for (const [width, height, across, aside, on] of [[375, 667, 0.5, -18, 'nothing'], [375, 667, 0.5, 18, 'nothing'], [390, 844, 0.5, 18, 'nothing'], [390, 844, 0.85, -20, 'Move down']] as const) {
            const when = `${width} x ${height}, the second tap ${Math.abs(aside)} pixels to the ${aside < 0 ? 'left' : 'right'}`;
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            await headOf(page, 'Bells').tap();
            expect(await pressTwice(page, 'finger', more, { across, aside, apart: 200 }), when).toEqual(['More: move, copy or remove', on]);
            expect.soft(await names(page), when).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
            await expect.soft(page.getByRole('menuitem'), when).toHaveCount(4, { timeout: 3000 });
        }
    });

    test('a press anywhere else puts a part\'s More away, and nothing more: on a phone as the finger comes up, on a computer as the button goes down', async ({ page }) => {
        const more = inspector(page).getByRole('button', { name: 'More: move, copy or remove' }), title = inspector(page).getByRole('heading', { level: 2 });
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page);
        await example(page);
        await headOf(page, 'Tune').tap();
        // On the part's name in the sheet, and on the page over the sheet, at its corner, where there is nothing to press.
        for (const tap of [() => title.tap(), () => page.touchscreen.tap(6, 6)]) {
            await more.tap();
            await expect(page.getByRole('menuitem')).toHaveCount(4);
            await tap();
            await expect(page.getByRole('menuitem')).toHaveCount(0);
            await expect(more).toHaveAttribute('aria-expanded', 'false');
            await expect(title).toHaveText('Tune');
        }
        // More opens again at its next press, however soon that comes.
        await headOf(page, 'Drum').tap();
        expect(await pressTwice(page, 'finger', more, { then: title, times: 3 })).toEqual(['More: move, copy or remove', 'nothing', 'More: move, copy or remove']);
        await expect(page.getByRole('menuitem'), 'pressed again at once').toHaveCount(4);
        // A double tap, too: the sheet is lower without the menu, and the second tap falls on a lane's head over it.
        expect(await pressTwice(page, 'finger', title)).toEqual(['nothing', 'Tune: Tune on the stave, 8 beats. Settings']);
        await expect(page.getByRole('menuitem')).toHaveCount(0);
        await expect(inspector(page)).toBeVisible();
        await expect(title, 'the settings open are those of the part they were of').toHaveText('Drum');
        // (Most of a finger apart, the browser counts them as two.)
        await more.tap();
        await expect(page.getByRole('menuitem')).toHaveCount(4);
        expect(await pressTwice(page, 'finger', title, { aside: -23, apart: 200 })).toEqual(['nothing', 'Tune: Tune on the stave, 8 beats. Settings']);
        await expect(page.getByRole('menuitem')).toHaveCount(0);
        await expect(title, 'and with the second tap most of a finger aside').toHaveText('Drum');
        await headOf(page, 'Tune').tap();
        await page.setViewportSize(COMPUTER);
        await more.click();
        await expect(page.getByRole('menuitem')).toHaveCount(4);
        const place = (await title.boundingBox())!;
        await page.mouse.move(place.x + place.width / 2, place.y + place.height / 2);
        await page.mouse.down();
        await expect(page.getByRole('menuitem')).toHaveCount(0);
        await page.mouse.up();
        await expect(more).toHaveAttribute('aria-expanded', 'false');
        await expect(title).toHaveText('Tune');
    });
});

test.describe('Ensemble: what is told of a step that takes the page to its top', () => {
    for (const [width, height] of [[390, 844], [360, 640]] as const) {
        test(`what "Try" has changed, and what a part taken out leaves, is told beside the button that has the focus (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            const seen = async (words: RegExp, button: string) => {
                await expect(told(page)).toHaveText(words);
                await expect(page.getByRole('button', { name: button, exact: true })).toBeFocused();
                await settled(page);
                await expect(told(page), 'what is told').toBeInViewport({ ratio: 1 });
                expect(await inSight(told(page)), 'with nothing over it').toBe(100);
            };
            await page.locator('.ens-try').last().click();
            await seen(/^"Bells" is now .* Its own music is not changed, and Undo puts it back\.$/, 'Undo');
            await page.getByRole('button', { name: 'Undo', exact: true }).click();
            // The one part that does not repeat is taken out: the piece goes on ending where it did, and says so.
            for (const name of ['Drum', 'Bells', 'Fruit']) {
                await headOf(page, name).click();
                await field(page, 'Repeat: when its music ends').selectOption({ label: 'Repeat' });
            }
            await headOf(page, 'Tune').click();
            await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
            await page.getByRole('menuitem', { name: 'Remove' }).click();
            await seen(/^Every part repeats now, so the piece still ends after bar 2\./, 'Add a board');
        });
    }
});

test.describe('Ensemble: the page moves to what is new, and only then', () => {
    for (const [width, height] of [[844, 390], [740, 360]] as const) {
        test(`on a phone held sideways, where the settings of a part come after the lanes, pressing its name brings them into sight (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            for (const part of ['Drum', 'Fruit']) {
                await headOf(page, part).click();
                await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText(part);
                await expect(inspector(page), part).toBeInViewport({ ratio: 0.95 });
            }
        });
    }

    for (const [width, height] of [[844, 390], [740, 360]] as const) {
        test(`on a phone held sideways nothing stays over the lanes: with the page scrolled to them three are whole in the window, with a part's settings open as without (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            for (const what of ['no part\'s settings open', 'a part\'s settings open']) {
                await page.locator('.ens-head').nth(1).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY));
                await settled(page);
                for (const lane of [1, 2, 3]) expect(await inSight(page.locator('.ens-head').nth(lane)), `${what}: lane ${lane + 1}`).toBe(100);
                await headOf(page, 'Tune').click();
                await settled(page);
            }
        });
    }

    test('what is told is brought into sight once: a teacher who has gone on down the page stays there at the next press', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 667 });
        await open(page);
        await example(page);
        await captureDownload(page, () => saveButton(page).click());
        await expect(told(page)).toContainText('Saved in this device\'s downloads as');
        await expect(told(page)).toBeInViewport({ ratio: 1 });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await settled(page);
        const at = await page.evaluate(() => window.scrollY);
        expect(at, 'what is told is out of sight').toBeGreaterThan(300);
        await expect(told(page)).not.toBeInViewport();
        await page.getByRole('button', { name: 'Larger: less of the piece in the window' }).click();
        await settled(page);
        await expect(told(page), 'it still stands').toHaveCount(1);
        expect(await page.evaluate(() => window.scrollY)).toBe(at);
    });
});

test.describe('Ensemble: short windows', () => {
    // A phone on its side, a tablet's half window, a small laptop, and a phone held upright.
    // In a low one (768 wide here) the toolbar goes up the page with the rest while a part's settings are open, be the piece's
    // open or shut; with only the piece's open it stays at the top. (On a phone, held either way, it never stays.)
    for (const [width, height, set] of [[844, 390, 'open'], [768, 600, 'open'], [768, 540, 'shut'], [1024, 640, 'open'], [390, 844, 'open'], [640, 360, 'open']] as const) {
        test(`a part's settings are shut with Close, and what "More" opens can be seen and pressed at once, whatever else is there (${width} x ${height}, the piece's settings ${set})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            await example(page);
            if (set === 'open') await openPiece(page);
            for (const part of ['Drum', 'Tune']) {
                await headOf(page, part).click();
                await openMore(page);
                await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
                await settled(page);
                const items = page.getByRole('menuitem');
                await expect(items).toHaveText(['Up', 'Down', 'Copy', 'Remove']);
                for (const item of await items.all()) expect(await inSight(item), `${part}: "${await item.textContent()}" is in sight`).toBeGreaterThanOrEqual(80);
                await page.keyboard.press('Escape');
                await expect(items).toHaveCount(0);
                // Pressed where it is, as a finger would: scrolled to first if it is out of the window, and with nothing over it.
                const close = inspector(page).getByRole('button', { name: `Close the settings of ${part}` });
                await close.scrollIntoViewIfNeeded();
                expect(await inSight(close), `${part}: Close is in sight`).toBeGreaterThanOrEqual(80);
                const at = (await close.boundingBox())!;
                await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
                await expect(inspector(page)).toBeHidden();
            }
        });
    }

    test('what "More" opens lies over the toolbar and not under it, where the toolbar stays with a part\'s settings open and is at its tallest: the piece\'s are open and one part is listened to alone (920 x 626)', async ({ page }) => {
        await page.setViewportSize({ width: 920, height: 626 });
        await open(page);
        await example(page);
        await openPiece(page);
        await headOf(page, 'Drum').click();
        await openMore(page);
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await settled(page);
        const items = page.getByRole('menuitem'), toolbar = (await page.locator('.ens-controls').boundingBox())!;
        await expect(page.locator('.ens-controls'), 'the toolbar stays').toHaveCSS('position', 'sticky');
        await expect(items).toHaveCount(4);
        for (const item of await items.all()) {
            expect(toolbar.y + toolbar.height - (await item.boundingBox())!.y, 'they are at one place in the window').toBeGreaterThanOrEqual(8);
            // (Read where the two meet: only the item's upper edge is over the toolbar.)
            expect(await item.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 4)); }), `${await item.textContent()}: over the toolbar`).toBe(true);
            expect(await inSight(item), (await item.textContent())!).toBeGreaterThanOrEqual(80);
        }
    });

    // With the piece's settings open and shut, since what they do to the toolbar's height is what hides things; and with
    // the browser's own text at twice its size, where a laptop's window has room for neither to stay over the lanes.
    for (const [width, height, parts, set, text] of [
        [1280, 800, 8, 'open', 16], [1024, 768, 8, 'open', 16], [1024, 640, 8, 'open', 16], [768, 540, 4, 'open', 16], [844, 390, 4, 'open', 16], [390, 844, 8, 'open', 16], [640, 360, 4, 'open', 16],
        [1024, 640, 8, 'shut', 16], [768, 540, 4, 'shut', 16], [720, 600, 4, 'shut', 16], [390, 844, 4, 'shut', 16], [375, 667, 4, 'shut', 16], [1366, 768, 4, 'open', 32], [1024, 768, 4, 'open', 32],
    ] as const) {
        test(`by the keyboard, nothing that has the focus is hidden under the toolbar or a part's settings, forwards or back (${width} x ${height}, ${parts} parts, the piece's settings ${set}${text === 16 ? '' : `, text of ${text} pixels`})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await textOf(page, text);
            await open(page);
            if (parts === 4) await example(page);
            else await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
            await expect(heads(page)).toHaveCount(parts);
            if (set === 'open') await openPiece(page);
            await page.locator('.ens-head-pick').nth(parts === 4 ? 1 : 5).focus();
            await page.keyboard.press('Enter');
            await openMore(page);
            // From the way back to the start menu to the last control there is, and back again.
            await page.getByRole('link', { name: 'Back to the start menu' }).focus();
            const round: string[][] = [];
            for (const key of ['Tab', 'Shift+Tab']) {
                const stops: string[] = [], hidden: string[] = [];
                for (let on = true; on && stops.length < 90;) {
                    const at = await focused(page), seen = await inSight(page.locator(':focus'));
                    stops.push(at);
                    // (The lanes may be higher than all the room there is: of them, half of one.)
                    if (at.includes('The beats of the piece')) { if (await lanesInSight(page) < (await heads(page).first().boundingBox())!.height / 2) hidden.push(`${at}: not half a lane`); }
                    else if (seen < 20) hidden.push(`${at}: ${seen} of 100`);
                    await page.evaluate(() => { document.querySelector('[data-was]')?.removeAttribute('data-was'); document.activeElement!.setAttribute('data-was', ''); });
                    await page.keyboard.press(key);
                    await settled(page);
                    on = await page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body && !document.activeElement.hasAttribute('data-was'));
                }
                // Past the last of them the browser itself has the focus: back to it, for the other way round.
                await page.locator('[data-was]').focus();
                expect(hidden, `${key}: has the focus and cannot be seen`).toEqual([]);
                round.push(stops);
            }
            expect(round[0].length, 'every control was come to').toBeGreaterThanOrEqual(set === 'open' ? 30 : 27);
            expect(round[1].reverse(), 'and again on the way back').toEqual(round[0]);
        });
    }

    // What is on the toolbar is in sight wherever the page is scrolled to, for as long as the toolbar stays over the lanes.
    test('by the keyboard, going along the toolbar leaves the lanes where they have been scrolled to, forwards and back', async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 640 });
        await open(page);
        await bring(page, ...Array.from({ length: 8 }, () => TWO_NOTES));
        await expect(heads(page)).toHaveCount(8);
        await openPiece(page);
        await page.evaluate(() => window.scrollTo(0, 300));
        await settled(page);
        await playButton(page).focus();
        for (const key of ['Tab', 'Shift+Tab']) for (let stop = 1; stop <= 9; stop++) {
            const was = await page.evaluate(() => window.scrollY);
            expect(was, 'the page is scrolled').toBeGreaterThan(200);
            await page.keyboard.press(key);
            await settled(page);
            expect(await page.evaluate(() => document.activeElement!.closest('.ens-controls') !== null), `${await focused(page)} is on the toolbar`).toBe(true);
            expect(Math.abs(await page.evaluate(() => window.scrollY) - was), `${key} to ${await focused(page)}: pixels the lanes have moved by`).toBe(0);
        }
        expect(await focused(page), 'back where it began').toContain('Play');
    });
});

test.describe('Ensemble: a piece is kept', () => {
    test.use({ viewport: COMPUTER });
    const kept = (page: Page) => api<{ here: boolean; onFile: boolean }>(page, 'kept');
    const steps = (page: Page) => api<{ undo: number; redo: number }>(page, 'steps');
    const toldFile = (page: Page) => page.locator('[data-told="file"]');
    const toldStart = (page: Page) => page.locator('[data-told="start"]');
    const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEPT);
    const savePiece = (page: Page) => captureDownload(page, () => saveButton(page).click());
    /** Give a file to the chooser that opens a piece (not the one that adds boards), and wait until it has been read. */
    const openFile = async (page: Page, name: string, text: string) => {
        await page.locator('#ens input[type=file]:not([multiple])').setInputFiles([{ name, mimeType: 'application/json', buffer: Buffer.from(text) }]);
        await api(page, 'brought');
    };
    const rename = async (page: Page, to: string) => { await page.getByLabel('Name of the piece').fill(to); await page.getByLabel('Name of the piece').press('Enter'); };
    const tempo = async (page: Page, to: string) => { await page.getByLabel('Tempo').fill(to); await page.getByLabel('Tempo').press('Enter'); };
    /** Whether the browser would be asked to check before the page is left. */
    const asks = (page: Page) => page.evaluate(() => {
        const leaving = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(leaving);
        return leaving.defaultPrevented;
    });
    /** What is kept of the pieces put away: each by its name, the last put away at the end; one that is no piece of this version, as its text. */
    const aside = (page: Page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? '[]') as string[]).map((text) => { const file = JSON.parse(text); return file.format === 1 ? file.piece.title as string : text; }), ASIDE);
    /** The page left by its own way out, which asks nothing, and come back to. */
    const leaveAndReturn = async (page: Page) => {
        expect(await asks(page), 'nothing would be lost, so nothing is asked').toBe(false);
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.waitForURL((url) => url.pathname === '/');
        await open(page, true);
    };
    const fileOf = (piece: unknown, over: Record<string, unknown> = {}) => JSON.stringify({ file: 'seesong-piece', format: 1, saved: '2026-12-28T10:00:00.000Z', piece, ...over }, null, 2);

    test('a tempo that is typed, with the next press on Menu, is kept: it is there when the page is come back to', async ({ page }) => {
        await open(page);
        await example(page);
        await tempoBox(page).focus();
        await retype(page, '100');
        const menu = (await page.getByRole('link', { name: 'Back to the start menu' }).boundingBox())!;
        await page.mouse.move(menu.x + menu.width / 2, menu.y + menu.height / 2);
        await page.mouse.down();
        // Kept as the press goes down, when the box gives its number: once it is let go of, the page may be gone at once.
        expect(JSON.parse((await stored(page))!).piece.tempo).toBe(100);
        await page.mouse.up();
        await page.waitForURL((url) => url.pathname === '/');
        await open(page, true);
        await expect(heads(page)).toHaveCount(4);
        expect((await piece(page))!.tempo).toBe(100);
    });

    test('Save gives the device a file that holds the whole piece; on a page that has never seen it, with no board to hand, it opens as the same piece and is drawn the same', async ({ page }) => {
        await open(page);
        await example(page);
        await rename(page, 'Autumn: "Samba" 3/4');
        await tempo(page, '96');
        const before = (await piece(page))!;
        await api(page, 'ready');
        await settled(page);
        const drawn = await api<string>(page, 'shown');

        const file = await savePiece(page);
        // Named after the piece, with what a file name cannot hold taken out, and what says it is a piece.
        expect(file.name).toBe('Autumn Samba 3 4.seesong-piece.json');
        const json = JSON.parse(file.buffer.toString('utf8'));
        expect(Object.keys(json)).toEqual(['file', 'format', 'saved', 'piece']);
        expect([json.file, json.format]).toEqual(['seesong-piece', 1]);
        expect(Math.abs(Date.parse(json.saved) - Date.now()), 'when it was saved').toBeLessThan(120_000);
        expect(json.piece, 'the piece as it is on the page: nothing left out, nothing added').toEqual(before);
        await expect(toldFile(page)).toHaveText('Saved in this device\'s downloads as "Autumn Samba 3 4.seesong-piece.json". It opens on another device too.');
        await expect(said(page)).toHaveText(/^Saved in this device's downloads as "Autumn Samba 3 4\.seesong-piece\.json"/);
        expect(await kept(page)).toEqual({ here: true, onFile: true });
        expect(await steps(page), 'saving is no step').toEqual({ undo: 3, redo: 0 });
        await expect(saveButton(page)).toBeFocused();
        // A double click saves once. And Ctrl+S saves the piece, where the browser would have saved the page: with
        // a name typed and not yet taken, the name is taken first and is the file's.
        const given: string[] = [];
        page.on('download', (d) => given.push(d.suggestedFilename()));
        await saveButton(page).dblclick();
        await expect.poll(() => given, 'a double click saves once').toEqual(['Autumn Samba 3 4.seesong-piece.json']);
        await page.getByLabel('Name of the piece').fill('Typed and not left');
        await page.keyboard.press('Control+s');
        await expect.poll(() => given, 'Ctrl+S saves the piece, under the name just typed').toEqual(['Autumn Samba 3 4.seesong-piece.json', 'Typed and not left.seesong-piece.json']);
        // The key held down is one saving: its repeats give the device no more files.
        await page.keyboard.down('Control');
        for (let i = 0; i < 4; i++) await page.keyboard.down('s');
        await page.keyboard.up('s');
        await page.keyboard.up('Control');
        await expect.poll(() => given.length).toBe(3);
        await page.waitForTimeout(400);
        expect(given, 'held, the key saved once').toHaveLength(3);
        expect((await piece(page))!.title).toBe('Typed and not left');
        await page.getByRole('button', { name: 'Undo' }).click();                              // the name as it was saved first
        expect(await piece(page)).toEqual(before);

        // Another device: a page with nothing kept, and none of the four boards. The button on the empty page opens
        // the device's own chooser, for one file.
        await open(page);
        await expect(heads(page)).toHaveCount(0);
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open a saved piece' }).click()]);
        expect(chooser.isMultiple()).toBe(false);
        await chooser.setFiles([{ name: file.name, mimeType: 'application/json', buffer: file.buffer }]);
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(4);
        expect(await piece(page), 'the same piece, to the last setting').toEqual(before);
        await expect(said(page)).toHaveText('"Autumn: "Samba" 3/4" is open.');
        await expect(told(page)).toHaveCount(0);                                                // nothing was left out, so nothing is told
        await expect(playButton(page)).toBeFocused();
        await api(page, 'ready');
        await settled(page);
        expect(await api<string>(page, 'shown'), 'and drawn the same').toBe(drawn);
        expect(await kept(page)).toEqual({ here: true, onFile: true });
        expect(await steps(page), 'opening is one step').toEqual({ undo: 1, redo: 0 });
        // It plays: every part of it sounds, from the file alone.
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        expect((await played(page))!.beats.filter((b) => b.beat >= 0).every((b) => b.peak > 0)).toBe(true);
    });

    test('the piece is kept on this device as it is changed: a page loaded again, or come back to, has it as it was left, and nothing is asked on the way out', async ({ page }) => {
        await open(page);
        expect(await stored(page), 'nothing kept before there is a piece').toBeNull();
        await example(page);
        await tempo(page, '72');
        await rename(page, 'Monday');
        const before = (await piece(page))!;
        expect(JSON.parse((await stored(page))!).piece, 'kept as it is, after each change').toEqual(before);
        expect(await kept(page)).toEqual({ here: true, onFile: false });
        expect(await asks(page), 'the browser is not asked to check: nothing would be lost').toBe(false);

        // The page loaded again.
        const keptText = (await stored(page))!;
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(page)).toHaveCount(4);
        expect(await piece(page)).toEqual(before);
        expect(await stored(page), 'what is kept is read, and not written again for being read').toBe(keptText);
        // It is there to be seen, so nothing is written over it; and it is said, for whoever does not see it.
        await expect(told(page)).toHaveCount(0);
        await expect(said(page)).toHaveText('"Monday", as you left it on this device.');
        expect(await steps(page), 'nothing before it to undo to').toEqual({ undo: 0, redo: 0 });

        // The page's own way out asks nothing, and coming back another time finds the piece.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.waitForURL((url) => url.pathname === '/');
        await open(page, true);
        await expect(heads(page)).toHaveCount(4);
        expect(await piece(page)).toEqual(before);

        // A change made after coming back is kept too, and so is that it is undone. There is nothing before that to undo to.
        await tempo(page, '100');
        expect(JSON.parse((await stored(page))!).piece.tempo).toBe(100);
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(JSON.parse((await stored(page))!).piece).toEqual(before);
        await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    });

    test('a piece undone back to nothing is not on show when the page is come back to, and is not lost: Undo brings it', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(heads(page)).toHaveCount(0);
        expect(await stored(page), 'nothing on show, so nothing kept as being on show').toBeNull();
        await page.getByRole('button', { name: 'Redo' }).click();
        expect(JSON.parse((await stored(page))!).piece).toEqual(before);
        await page.getByRole('button', { name: 'Undo' }).click();
        await leaveAndReturn(page);
        await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
        await expect(toldStart(page)).toHaveText('"Example piece" is put away. Undo brings it back.');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await piece(page)).toEqual(before);
    });

    test('New puts the piece away and shows the empty page; Undo brings the piece back, on this page and on one loaded again', async ({ page }) => {
        await open(page);
        await example(page);
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
        await expect(heads(page)).toHaveCount(0);
        expect(await api(page, 'playing'), 'the piece is not left playing').toMatchObject({ playing: false });
        await expect(toldStart(page)).toHaveText('"Example piece" is put away. Undo brings it back.');
        await expect(said(page)).toHaveText('A new piece: add a board to begin it. "Example piece" is put away. Undo brings it back.');
        await expect(page.getByRole('button', { name: 'Add a board' }).first()).toBeFocused();
        // No piece, so none of a piece's own buttons: but Undo, to bring it back.
        for (const name of ['New piece: this one is put away', 'Save the piece as a file']) await expect(page.getByRole('button', { name })).toBeHidden();
        expect(await stored(page)).toBeNull();
        expect(await steps(page)).toEqual({ undo: 2, redo: 0 });
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(heads(page)).toHaveCount(4);
        expect(JSON.parse((await stored(page))!).piece.title).toBe('Example piece');
        // New, and the page loaded again: the empty page, which says what it said before, and it is still so.
        const before = await piece(page);
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
        await expect(toldStart(page)).toHaveText('"Example piece" is put away. Undo brings it back.');
        await expect(said(page)).toHaveText('"Example piece" is put away. Undo brings it back.');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await piece(page)).toEqual(before);
        await expect(said(page)).toHaveText('Undone. "Example piece" is open.');
    });

    test('a piece put away by New, Open, Undo or Redo is not lost by leaving the page: it is come back to whole, the last put away first', async ({ page }) => {
        await open(page);
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' }), fresh = page.getByRole('button', { name: 'New piece: this one is put away' });
        const made: Shown[] = [];
        for (const [name, beats] of [['First', '72'], ['Second', '96']]) {
            await example(page);
            await rename(page, name);
            await tempo(page, beats);
            made.push((await piece(page))!);
            await fresh.click();
        }
        expect(await aside(page)).toEqual(['First', 'Second']);
        // Two New, one after the other, and the page left: both are there, the last put away at the first press of Undo.
        await leaveAndReturn(page);
        await expect(toldStart(page)).toHaveText('"Second" is put away. Undo brings it back.');
        expect(await steps(page)).toEqual({ undo: 2, redo: 0 });
        await undo.click();
        expect(await piece(page), 'as it was, to the last setting').toEqual(made[1]);
        await undo.click();
        expect(await piece(page)).toEqual(made[0]);
        await expect(undo).toBeDisabled();
        // Left with the first on show: it is on show again, and the other is behind it. Nothing need be told of either.
        await leaveAndReturn(page);
        expect(await piece(page)).toEqual(made[0]);
        await expect(told(page)).toHaveCount(0);
        expect(await aside(page)).toEqual(['Second']);
        // One opened from its file in place of it, and the page left: Undo brings back the one it took the place of, and
        // then the one before that.
        await openFile(page, 'third.seesong-piece.json', fileOf({ ...made[0], id: 'piece-third', title: 'Third' }));
        await expect(toldFile(page)).toHaveText('In place of "First": Undo brings that back.');
        await leaveAndReturn(page);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Third');
        expect(await steps(page)).toEqual({ undo: 2, redo: 0 });
        await undo.click();
        expect(await piece(page)).toEqual(made[0]);
        await expect(toldFile(page)).toHaveText('In place of "Third": Redo brings that back.');
        // Left there: what Redo would have brought back is kept as well, and is Undo's when the page is come back to.
        await leaveAndReturn(page);
        expect(await piece(page)).toEqual(made[0]);
        await undo.click();
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Third');
        // A change to it, which forgets what Redo had, forgets no piece: all three are still there.
        await tempo(page, '60');
        await expect(redo).toBeDisabled();
        expect([...(await aside(page)), JSON.parse((await stored(page))!).piece.title].sort()).toEqual(['First', 'Second', 'Third']);
        await leaveAndReturn(page);
        await expect(page.getByLabel('Tempo')).toHaveValue('60');
        await undo.click();
        expect(await piece(page)).toEqual(made[0]);
        await undo.click();
        expect(await piece(page)).toEqual(made[1]);
    });

    test('gone back past with Undo, a piece is kept as it was left, and not as it was first begun', async ({ page }) => {
        await open(page);
        const undo = page.getByRole('button', { name: 'Undo' }), name = page.getByLabel('Name of the piece');
        await example(page);
        await rename(page, 'Autumn');
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await example(page);
        await rename(page, 'Winter');
        await tempo(page, '120');
        const winter = (await piece(page))!;
        // Undo until Autumn is back, as the page says: through every step of Winter to its first, and past it.
        for (let i = 0; i < 4; i++) await undo.click();
        await expect(name).toHaveValue('Autumn');
        expect(await aside(page)).toEqual(['Winter']);
        await leaveAndReturn(page);
        await expect(name).toHaveValue('Autumn');
        await undo.click();
        expect(await piece(page), 'Winter, to its last setting').toEqual(winter);
        // Autumn changed, there is nothing for Redo: Winter is there still.
        await page.getByRole('button', { name: 'Redo' }).click();
        await tempo(page, '70');
        await leaveAndReturn(page);
        await undo.click();
        expect(await piece(page)).toEqual(winter);
    });

    test('Undo and Redo to another piece leave nothing of the last one going: it is not left playing, nor on a beat of it, nor with a part of it chosen or heard alone', async ({ page }) => {
        await open(page);
        await example(page);
        // Two pieces of the same parts: whatever of the last one were kept would be found again in the other.
        await openFile(page, 'second.seesong-piece.json', fileOf({ ...(await piece(page))!, id: 'piece-second', title: 'Second' }));
        for (const [press, now] of [['Undo', 'Example piece'], ['Redo', 'Second']] as const) {
            await headOf(page, 'Drum').click();
            await field(page, 'Listen to').selectOption({ label: 'This part alone' });
            await expect(page.locator('.ens-hearing')).toBeVisible();
            await page.getByRole('button', { name: 'Next beat' }).click();
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            await page.getByRole('button', { name: press }).click();
            await expect(page.getByLabel('Name of the piece')).toHaveValue(now);
            expect(await api(page, 'playing'), `${press}: not left playing`).toMatchObject({ playing: false });
            await expect(playButton(page)).toHaveText('Play');
            await expect(beatLabel(page), `${press}: before its first beat`).toHaveText('Before beat 1 of 8');
            await expect(inspector(page), `${press}: no part chosen`).toBeHidden();
            await expect(page.locator('.ens-hearing'), `${press}: every part heard`).toBeHidden();
        }
        // By way of the empty page too: a piece begun there, and one come back to past it, are before their first beat.
        const onTo = async (beats: number) => { for (let i = 0; i < beats; i++) await page.getByRole('button', { name: 'Next beat' }).click(); };
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await example(page);
        await onTo(3);
        await expect(beatLabel(page)).not.toHaveText('Before beat 1 of 8');
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(heads(page), 'the empty page').toHaveCount(0);
        await example(page);
        await expect(beatLabel(page), 'a piece begun after Undo').toHaveText('Before beat 1 of 8');
        await onTo(2);
        for (const _ of ['the empty page', 'Second']) await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Second');
        await expect(beatLabel(page), 'one come back to past the empty page').toHaveText('Before beat 1 of 8');
        // And by way of a piece whose only part is taken off it.
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await bring(page, SMALL);
        await expect(heads(page)).toHaveCount(1);
        await onTo(3);
        await headOf(page, 'Small').click();
        await openMore(page);
        await inspector(page).getByRole('button', { name: /^More: move, copy or remove/ }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(heads(page), 'the empty page').toHaveCount(0);
        await example(page);
        await expect(beatLabel(page), 'a piece begun after the last part of another was taken off it').toHaveText('Before beat 1 of 8');
    });

    test('the same piece put away twice (the example, or a file, opened again) is kept once; one with a change to it is another', async ({ page }) => {
        await open(page);
        const fresh = page.getByRole('button', { name: 'New piece: this one is put away' });
        for (let i = 0; i < 3; i++) {
            await example(page);
            await fresh.click();
        }
        expect(await aside(page)).toEqual(['Example piece']);
        // The same on show again, it is put away still: what is changed is the one on show, on this page or on one loaded again.
        await example(page);
        expect(await aside(page)).toEqual(['Example piece']);
        await open(page, true);
        await tempo(page, '100');
        expect(await aside(page)).toEqual(['Example piece']);
        expect(JSON.parse((await stored(page))!).piece.tempo).toBe(100);
        await fresh.click();
        expect(await aside(page)).toEqual(['Example piece', 'Example piece']);
        await leaveAndReturn(page);
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByLabel('Tempo')).toHaveValue('100');
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByLabel('Tempo')).toHaveValue('80');
        await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    });

    /**
     * A device with so much room and no more: `__room` characters for all that is kept there, once that is set on the page.
     * It says what was asked of it, in order.
     */
    const littleRoom = (page: Page) => page.addInitScript(() => {
        const [set, take] = [Storage.prototype.setItem, Storage.prototype.removeItem];
        const w = window as any;
        w.__wrote = [];
        Storage.prototype.setItem = function (name: string, text: string) {
            const others = Object.keys(this).filter((k) => k !== name).reduce((n, k) => n + this.getItem(k)!.length, 0);
            if (w.__room !== undefined && others + text.length > w.__room) { w.__wrote.push(`no room: ${name}`); throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }
            w.__wrote.push(name);
            set.call(this, name, text);
        };
        Storage.prototype.removeItem = function (name: string) { w.__wrote.push(`off: ${name}`); take.call(this, name); };
    });
    const wrote = (page: Page) => page.evaluate(() => (window as any).__wrote.splice(0) as string[]);
    /** Leave the device room for this many characters more than it holds. */
    const leaveRoom = (page: Page, more: number) => page.evaluate((n) => { (window as any).__room = Object.keys(localStorage).reduce((sum, k) => sum + localStorage.getItem(k)!.length, n); }, more);
    /** All that is on the device, by name: the piece on show there first, and then the ones put away. */
    const onDevice = async (page: Page) => { const text = await stored(page); return [text === null ? null : JSON.parse(text).piece.title as string, ...(await aside(page))]; };
    const notKept = (page: Page) => page.locator('.ens-notes .ens-not-kept');
    const SMALL = cardBoard('Small.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'Small' });

    test('a piece goes to its other place on the device before it is let go of in the first; with no room for it in both at once, it is put in the second as it is let go; and with none for it in the second, it stays in the first', async ({ page }) => {
        await littleRoom(page);
        const fresh = page.getByRole('button', { name: 'New piece: this one is put away' }), undo = page.getByRole('button', { name: 'Undo' });
        await open(page);
        await example(page);
        await wrote(page);
        await fresh.click();
        expect(await wrote(page), 'put away first, and then let go').toEqual([ASIDE, `off: ${KEPT}`]);
        await undo.click();
        expect(await wrote(page), 'on show first, and then off the list').toEqual([KEPT, `off: ${ASIDE}`]);
        const long = (await stored(page))!.length;
        // Among the ones put away it is longer, as a text inside a text: there is room for that, and not for both.
        await page.evaluate((room) => { (window as any).__room = room; }, Math.round(long * 1.6));
        await fresh.click();
        expect(await wrote(page), 'let go of, and put away').toEqual([`no room: ${ASIDE}`, `off: ${KEPT}`, ASIDE]);
        expect(await onDevice(page)).toEqual([null, 'Example piece']);
        await expect(toldStart(page), 'it is not said to be lost').toHaveText('"Example piece" is put away. Undo brings it back.');
        expect(await asks(page), 'it is kept, so nothing is asked').toBe(false);
        await undo.click();
        expect(await onDevice(page)).toEqual(['Example piece']);
        // Room for it where it is, and nowhere else: it is there still, and nothing is said to be wrong.
        await leaveRoom(page, 10);
        await wrote(page);
        await fresh.click();
        expect(await wrote(page), 'put back as it was').toEqual([`no room: ${ASIDE}`, `off: ${KEPT}`, `no room: ${ASIDE}`, KEPT]);
        expect((await stored(page))!.length).toBe(long);
        await expect(toldStart(page)).toHaveText('"Example piece" is put away. Undo brings it back.');
        expect(await asks(page)).toBe(false);
        await leaveAndReturn(page);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Example piece');
    });

    test('with little room on the device, a piece that Undo has gone back past is not written over by the one begun after it: that one is not kept, the page says so while it is so, and leaving asks', async ({ page }) => {
        await littleRoom(page);
        await open(page);
        const undo = page.getByRole('button', { name: 'Undo' }), name = page.getByLabel('Name of the piece');
        await example(page);
        await rename(page, 'Winter concert');
        await leaveRoom(page, 100);
        for (let i = 0; i < 2; i++) await undo.click();
        await expect(heads(page), 'the empty page').toHaveCount(0);
        await bring(page, SMALL);
        await expect(heads(page)).toHaveCount(1);
        expect(await onDevice(page), 'the piece that was finished is safe').toEqual(['Winter concert']);
        await expect(notKept(page)).toBeVisible();
        expect(await asks(page)).toBe(true);
        // On this page Undo has it too. (The new one is Redo's then, and is told of as it goes.)
        await undo.click();
        await expect(toldStart(page)).toHaveText('This device could not keep "My piece": save it before you leave.');
        await page.getByRole('button', { name: 'Redo' }).click();
        await expect(heads(page)).toHaveCount(1);
        // Saved as a file, the new one is safe as well; and the page opened again has the other.
        await savePiece(page);
        await expect(notKept(page)).toHaveCount(0);
        await leaveAndReturn(page);
        await expect(name).toHaveValue('Winter concert');
        await expect(heads(page)).toHaveCount(4);
    });

    test('Redo into a piece: what it came to is kept beside the step on show, until Redo has come to that or the piece is changed', async ({ page }) => {
        await open(page);
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' }), name = page.getByLabel('Name of the piece');
        await example(page);
        await rename(page, 'Winter');
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await example(page);
        await rename(page, 'Spring');
        await tempo(page, '120');
        const spring = (await piece(page))!;
        const backToWinter = async () => { for (let i = 0; i < 4; i++) await undo.click(); await expect(name).toHaveValue('Winter'); };
        const intoSpring = async () => { for (let i = 0; i < 2; i++) await redo.click(); await expect(name).toHaveValue('Example piece'); };
        await backToWinter();
        await intoSpring();
        expect(await onDevice(page), 'as it was begun, on show; and as it was left').toEqual(['Example piece', 'Winter', 'Spring']);
        for (let i = 0; i < 2; i++) await redo.click();
        expect(await piece(page)).toEqual(spring);
        expect(await onDevice(page), 'come to: once').toEqual(['Spring', 'Winter']);
        // Changed on the way, it goes on from there: what it had come to is another's no longer to have, and is put away.
        await backToWinter();
        await intoSpring();
        await leaveAndReturn(page);
        await expect(name).toHaveValue('Example piece');
        await undo.click();
        expect(await piece(page), 'Spring, to its last setting').toEqual(spring);
        await undo.click();
        await expect(name).toHaveValue('Winter');
    });

    test('put away by New or by Open while Redo is only on its way into it, a piece is put away as it was left: Undo comes to that first, and it is there when the page is come back to', async ({ page }) => {
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' }), fresh = page.getByRole('button', { name: 'New piece: this one is put away' });
        for (const by of ['New', 'Open'] as const) await test.step(by, async () => {
            await open(page);
            await example(page);
            await rename(page, 'Winter');
            await tempo(page, '120');
            const winter = (await piece(page))!;
            for (let i = 0; i < 3; i++) await undo.click();
            await expect(heads(page)).toHaveCount(0);
            await redo.click();
            await expect(page.getByLabel('Name of the piece'), 'as it was begun').toHaveValue('Example piece');
            const press = async () => { if (by === 'New') await fresh.click(); else await openFile(page, 'third.seesong-piece.json', fileOf({ ...winter, id: 'piece-third', title: 'Third' })); };
            await press();
            await undo.click();
            expect(await piece(page), 'Winter, to its last setting').toEqual(winter);
            await redo.click();
            await leaveAndReturn(page);
            if (by === 'New') await expect(heads(page)).toHaveCount(0); else await expect(page.getByLabel('Name of the piece')).toHaveValue('Third');
            await undo.click();
            expect(await piece(page), 'and so on a page come back to').toEqual(winter);
        });
    });

    test('on a device that keeps nothing, a piece the page has told of is Undo\'s until the page is left, whatever is changed after that', async ({ page }) => {
        await noStorage(page);
        await open(page);
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' }), name = page.getByLabel('Name of the piece');
        await example(page);
        await rename(page, 'Winter');
        await openFile(page, 'spring.seesong-piece.json', fileOf({ ...(await piece(page))!, id: 'piece-spring', title: 'Spring' }));
        await rename(page, 'Spring concert');
        for (let i = 0; i < 2; i++) await undo.click();
        await expect(name).toHaveValue('Winter');
        await expect(toldFile(page)).toHaveText('In place of "Spring": Redo brings that back. This device could not keep "Spring": save it before you leave.');
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        const ask = page.getByRole('dialog', { name: 'Leave this piece?' });
        await expect(ask.locator('p')).toHaveText('This device could not keep the piece, and it has not been saved. It is lost when you leave. To keep it, stay and press Save.');
        await ask.getByRole('button', { name: 'Stay here' }).click();
        // A change to Winter forgets what Redo had. What Spring concert came to is Undo's then: before Winter was begun.
        await tempo(page, '90');
        await expect(redo).toBeDisabled();
        for (let i = 0; i < 3; i++) await undo.click();
        await expect(name).toHaveValue('Spring concert');
        await savePiece(page);
        for (let i = 0; i < 3; i++) await redo.click();
        await expect(name).toHaveValue('Winter');
        await expect(page.getByLabel('Tempo')).toHaveValue('90');
        await savePiece(page);
        expect(await asks(page), 'both are saved: nothing would be lost').toBe(false);
    });

    test('a device that filled up while a piece grew has it still as it was when there was room, after New too', async ({ page }) => {
        await littleRoom(page);
        await open(page);
        await example(page);
        await rename(page, 'Winter concert');
        await leaveRoom(page, 100);
        await expect(notKept(page)).toHaveCount(0);
        await bring(page, SMALL);
        await expect(heads(page)).toHaveCount(5);
        await expect(notKept(page)).toBeVisible();
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await expect(toldStart(page)).toHaveText('"Winter concert" is put away. Undo brings it back. This device could not keep "Winter concert": save it before you leave.');
        expect(await onDevice(page)).toEqual(['Winter concert']);
        expect(JSON.parse((await stored(page))!).piece.parts, 'with the four parts there was room for').toHaveLength(4);
        expect(await asks(page)).toBe(true);
        // The page gone without a word, as when a tablet closes it: that much of the piece is there.
        await open(page, true);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Winter concert');
        await expect(heads(page)).toHaveCount(4);
    });

    test('what is told as Undo comes to the empty page is told there, in sight, also where something typed was refused on the way', async ({ page }) => {
        await noStorage(page);
        for (const typed of [null, '999'] as const) {
            await open(page);
            await example(page);
            const at = (await page.getByRole('button', { name: 'Undo' }).boundingBox())!;
            if (typed !== null) await page.getByLabel('Tempo').fill(typed);
            await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
            await expect(heads(page), 'the empty page').toHaveCount(0);
            await expect(told(page), 'one line, in sight').toHaveCount(1);
            await expect(toldStart(page)).toHaveText(/This device could not keep "Example piece": save it before you leave\.$/);
            await expect(toldStart(page)).toBeInViewport({ ratio: 1 });
        }
    });

    /** A device that refuses the pieces put away, while `__full` is set on the page. */
    const noRoomAside = (page: Page) => page.addInitScript((key) => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name: string, text: string) {
            if (name === key && (window as any).__full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            set.call(this, name, text);
        };
    }, ASIDE);

    test('where a piece cannot be put away it stays where it is on the device, and it is the one begun after it that is not kept; with room again, all of them are', async ({ page }) => {
        await noRoomAside(page);
        await open(page);
        const fresh = page.getByRole('button', { name: 'New piece: this one is put away' });
        await example(page);
        await rename(page, 'Sunday');
        await fresh.click();
        await example(page);
        await rename(page, 'Monday');
        await page.evaluate(() => { (window as any).__full = true; });
        await fresh.click();
        await expect(toldStart(page)).toHaveText('"Monday" is put away. Undo brings it back.');
        await expect(toldStart(page)).not.toHaveClass(/\brefused\b/);
        expect(await onDevice(page), 'with nothing on show, it is where it was').toEqual(['Monday', 'Sunday']);
        expect(await asks(page)).toBe(false);
        await example(page);
        await rename(page, 'Tuesday');
        expect(await onDevice(page), 'the two that were safe are safe').toEqual(['Monday', 'Sunday']);
        await expect(told(page), 'and nothing is told of them').toHaveCount(0);
        await expect(notKept(page), 'the one on show is not kept').toBeVisible();
        expect(await asks(page)).toBe(true);
        // Put away as well, it is told of, once; and it can be brought back and saved.
        await fresh.click();
        await expect(toldStart(page)).toHaveText('"Tuesday" is put away. Undo brings it back. This device could not keep "Tuesday": save it before you leave.');
        await expect(toldStart(page)).toHaveClass(/\brefused\b/);
        await expect(said(page)).toHaveText(/This device could not keep "Tuesday": save it before you leave\.$/);
        await page.getByRole('button', { name: 'Undo' }).click();
        await savePiece(page);
        expect(await asks(page), 'saved, it is not asked about').toBe(false);
        // The next change finds room.
        await page.evaluate(() => { (window as any).__full = false; });
        await tempo(page, '90');
        await expect(notKept(page)).toHaveCount(0);
        expect(await onDevice(page)).toEqual(['Tuesday', 'Sunday', 'Monday']);
        await leaveAndReturn(page);
        for (const name of ['Tuesday', 'Monday', 'Sunday']) {
            await expect(page.getByLabel('Name of the piece')).toHaveValue(name);
            if (name !== 'Sunday') await page.getByRole('button', { name: 'Undo' }).click();
        }
    });

    test('the ninth piece put away takes the first off this device: that is told, by its name, as it goes', async ({ page }) => {
        await open(page);
        await example(page);
        const one = (await piece(page))!;
        const eight = JSON.stringify(Array.from({ length: 8 }, (_, i) => fileOf({ ...one, id: `piece-${i + 1}`, title: `Lesson ${i + 1}` })));
        await rename(page, 'Lesson 9');
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [ASIDE, eight] as const);
        await open(page, true);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Lesson 9');
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await expect(toldStart(page)).toHaveText('"Lesson 9" is put away. Undo brings it back. There is no more room for the oldest, "Lesson 1": Undo has it until you leave.');
        await expect(toldStart(page)).toHaveClass(/\brefused\b/);
        await expect(said(page)).toHaveText(/There is no more room for the oldest, "Lesson 1": Undo has it until you leave\.$/);
        expect(await aside(page)).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Lesson ${n}`));
        expect(await asks(page), 'it was told, and is not asked about').toBe(false);
        // As it says: Undo has it on this page, and it is kept again.
        for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Lesson 1');
        expect(JSON.parse((await stored(page))!).piece.title).toBe('Lesson 1');
        expect(await aside(page), 'the last on show is at the end').toEqual([9, 8, 7, 6, 5, 4, 3, 2].map((n) => `Lesson ${n}`));
    });

    test('brought back by the browser as it was left, the page asks about leaving afresh; and where another page has been at work since, it is loaded again and shows what is kept now', async ({ page }) => {
        /** What the browser tells a page that it has kept, and shows again, not loaded anew. */
        const shownAgain = (persisted: boolean) => page.evaluate((p) => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: p })); }, persisted);
        const mark = () => page.evaluate(() => { (window as any).__here = true; });
        const marked = () => page.evaluate(() => (window as any).__here === true);
        await open(page);
        await example(page);
        await rename(page, 'Autumn');
        await mark();
        await shownAgain(true);
        // Another page puts a piece in its place, and Autumn away as a page does: this one still shows Autumn, and any change
        // to it would write over that.
        const other = fileOf({ ...(await piece(page))!, id: 'piece-other', title: 'Winter' }), autumn = (await stored(page))!;
        const winter = () => page.evaluate(([kept, text, away, list]) => { localStorage.setItem(kept, text); localStorage.setItem(away, list); }, [KEPT, other, ASIDE, JSON.stringify([autumn])] as const);
        await winter();
        await shownAgain(false);
        await page.waitForTimeout(300);
        expect(await marked(), 'nothing has changed, or it was loaded anew: it is not loaded again').toBe(true);
        await Promise.all([page.waitForEvent('load'), shownAgain(true)]);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Winter');
        expect(await marked()).toBe(false);
        expect(await stored(page), 'what the other page kept is as it was').toBe(other);
    });

    test('left by "Leave" and come back to as it was, the page asks again before it is left', async ({ page }) => {
        await noStorage(page);
        await open(page);
        await example(page);
        // The start menu does not come (it answers with nothing to show), so this page stays, as the browser's Back would bring it.
        await page.route((url) => url.pathname === '/', (route) => route.fulfill({ status: 204 }));
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await Promise.all([page.waitForRequest((r) => new URL(r.url()).pathname === '/'), page.getByRole('button', { name: 'Leave' }).click()]);
        expect(await asks(page), 'answered: not asked twice').toBe(false);
        await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
        expect(await asks(page), 'come back to').toBe(true);
    });

    test('a file that is not a piece this page can show is not opened in part: it is told what it is, and the piece on show is as it was', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        const BOARD = cardBoard(savedName('My Syllable board'), 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board' });
        // Nine parts, each the fruit (which plays once: a piece needs a part that ends), is a piece, and more than the page shows.
        const nine = { ...before, parts: Array.from({ length: 9 }, (_, i) => ({ ...before.parts[3], id: `part-${i + 1}`, name: `Fruit ${i + 1}` })) };
        const refused: [name: string, text: string, why: string][] = [
            [BOARD.name, BOARD.text, 'It is a board, not a piece. Add it with "Add".'],
            ['notes.txt', 'Not a piece.', 'It is not a piece saved from this page.'],
            ['other.json', JSON.stringify({ hello: 'there' }), 'It is not a piece saved from this page.'],
            ['later.seesong-piece.json', fileOf(before, { format: 2 }), 'It was saved by a newer version of SeeSong (a piece file of kind 2; this version reads kind 1). Nothing of it was opened.'],
            ['later-piece.seesong-piece.json', fileOf({ ...before, version: 4 }), 'It was saved by a newer version of SeeSong (a piece of kind 4; this version reads kind 3). Nothing of it was opened.'],
            ['nine.seesong-piece.json', fileOf(nine), 'It has 9 parts, and this page takes up to 8 in a piece. Nothing of it was opened.'],
        ];
        for (const [name, text, why] of refused) {
            await openFile(page, name, text);
            await expect(toldFile(page), name).toHaveText(`"${name}" was not opened. ${why}`);
            await expect(toldFile(page), name).toHaveClass(/\brefused\b/);
            await expect(said(page), name).toHaveText(`"${name}" was not opened. ${why}`);
            expect(await piece(page), `${name}: the piece on show is as it was`).toEqual(before);
            expect(await steps(page), name).toEqual({ undo: 1, redo: 0 });
        }
        // A piece changed by hand so that it is no longer one: said, with what is wrong, and not opened as far as it goes.
        await openFile(page, 'changed.seesong-piece.json', fileOf({ ...before, tempo: 'fast' }));
        await expect(toldFile(page)).toHaveText(/^"changed\.seesong-piece\.json" was not opened\. The piece in it cannot be read: "tempo" .+ Nothing of it was opened\.$/);
        expect(await piece(page)).toEqual(before);
        // The same on the empty page, told there.
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await openFile(page, BOARD.name, BOARD.text);
        await expect(page.locator('[data-told="start"]')).toHaveText(`"${BOARD.name}" was not opened. It is a board, not a piece. Add it with "Add".`);
        await expect(heads(page)).toHaveCount(0);

        // Something in the file that this version does not know is left out, and said: the piece opens.
        await openFile(page, 'more.seesong-piece.json', fileOf(before, { colours: ['red'] }));
        await expect(heads(page)).toHaveCount(4);
        expect(await piece(page)).toEqual(before);
        await expect(toldFile(page)).toHaveText('The file also holds "colours", which this version of SeeSong does not know: it was left out.');
        await expect(toldFile(page)).not.toHaveClass(/\brefused\b/);
    });

    test('a piece opened in place of another is a step: Undo brings back the one it took the place of; a piece that was playing is not left playing', async ({ page }) => {
        await open(page);
        await example(page);
        const first = await savePiece(page);
        await rename(page, 'Second');
        await tempo(page, '120');
        const second = (await piece(page))!;
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Pause');
        await page.getByRole('button', { name: 'Next beat' }).click();
        // The toolbar's Open, by the device's chooser.
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open a saved piece' }).click()]);
        await chooser.setFiles([{ name: first.name, mimeType: 'application/json', buffer: first.buffer }]);
        await api(page, 'brought');
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Example piece');
        await expect(toldFile(page)).toHaveText('In place of "Second": Undo brings that back.');
        await expect(said(page)).toHaveText('"Example piece" is open. In place of "Second": Undo brings that back.');
        expect(await api(page, 'playing')).toMatchObject({ playing: false });
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        expect((await piece(page))!.tempo).toBe(80);
        expect(await kept(page)).toEqual({ here: true, onFile: true });
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await piece(page)).toEqual(second);
        expect(await kept(page), 'the piece brought back is not the one on file').toEqual({ here: true, onFile: false });
        await page.getByRole('button', { name: 'Redo' }).click();
        expect((await piece(page))!.title).toBe('Example piece');
        // The piece on show opened again from its own file is no step, and is said to be open.
        const stepsBefore = await steps(page);
        await openFile(page, first.name, first.buffer.toString('utf8'));
        await expect(said(page)).toHaveText('"Example piece" is open.');
        expect(await steps(page)).toEqual(stepsBefore);
        // It is the same piece as it was: kept, and a change to it is taken back as a change, not as another piece.
        expect(await kept(page)).toEqual({ here: true, onFile: true });
        await tempo(page, '90');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page))!.tempo).toBe(80);
        await expect(said(page)).toHaveText('Undone.');
        await expect(toldFile(page)).toBeHidden();
    });

    test('the step that made a piece is undone as any other is: nothing is told of a piece put away, and Redo has it back', async ({ page }) => {
        await open(page);
        await example(page);
        const made = (await piece(page))!;
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
        await expect(said(page)).toHaveText('Undone.');
        await expect(toldStart(page)).toBeHidden();
        await page.getByRole('button', { name: 'Redo' }).click();
        expect(await piece(page)).toEqual(made);
        await expect(said(page)).toHaveText('Done again. "Example piece" is open.');
    });

    test('a saved piece is not a board: given with boards, or to a page with a piece on it, it is left alone and what to do is said; dropped alone on the empty page, it is opened', async ({ page }) => {
        await open(page);
        await example(page);
        const file = await savePiece(page);
        const before = (await piece(page))!;
        const DRUM = cardBoard(savedName('My Syllable board'), 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board' });
        // Through "Add a board", with a board: the board is added, the piece is not.
        await page.locator('#ens input[type=file][multiple]').setInputFiles([
            { name: file.name, mimeType: 'application/json', buffer: file.buffer },
            { name: DRUM.name, mimeType: 'application/json', buffer: Buffer.from(DRUM.text) },
        ]);
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(5);
        await expect(told(page)).toHaveText(`"${file.name}" is a saved piece, not a board. Open it on its own, with Open.`);
        expect((await piece(page))!.parts.slice(0, 4)).toEqual(before.parts);
        // A piece from a newer version, which this page could not open, is still known for a piece and not read as a board.
        await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: 'later.seesong-piece.json', mimeType: 'application/json', buffer: Buffer.from(fileOf(before, { format: 2 })) }]);
        await api(page, 'brought');
        await expect(told(page)).toHaveText('"later.seesong-piece.json" is a saved piece, not a board. Open it on its own, with Open.');
        await expect(heads(page)).toHaveCount(5);
        // Dropped alone on a page that has a piece: not opened over it.
        const drop = (name: string, text: string) => page.evaluate(([n, t]) => {
            const data = new DataTransfer();
            data.items.add(new File([t], n, { type: 'application/json' }));
            document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
        }, [name, text] as const);
        await drop(file.name, file.buffer.toString('utf8'));
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(5);
        await expect(told(page)).toHaveText(`"${file.name}" is a saved piece, not a board. Open it on its own, with Open.`);
        // Dropped alone on the empty page: opened, as Open would open it.
        await open(page);
        await drop(file.name, file.buffer.toString('utf8'));
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(4);
        expect(await piece(page)).toEqual(before);
        await expect(said(page)).toHaveText('"Example piece" is open.');
    });

    test('a board with pictures of the teacher\'s own on it: the part is its music, and that the pictures are not in the piece is said as it is added', async ({ page }) => {
        const cards = (['ta', 'ta-di', 'ta-a'] as const).map((card, i) => ({ x: i * 180, y: 0, width: 150, height: 150, picture: `data:image/jpeg;base64,/9j/4AAQ${card}`, card }));
        const own = (x: number) => ({ x, y: 400, width: 150, height: 150, picture: 'data:image/jpeg;base64,/9j/4AAQown' });
        const ONE = cardBoard(savedName('Our drum'), 'syllables', [], { title: 'Our drum', pages: [{ width: 794, height: 1123, tiles: [...cards, own(0)] }] });
        const TWO = cardBoard(savedName('Our shaker'), 'syllables', [], { title: 'Our shaker', pages: [{ width: 794, height: 1123, tiles: [own(0), ...cards, own(200)] }] });
        const PLAIN = cardBoard(savedName('Plain'), 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'Plain' });
        await open(page);
        await bring(page, ONE);
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(1);
        await expect(told(page)).toHaveText(`"${ONE.name}" has a picture on it that is not played, so it is no part of its music: a part is the music, shown with its cards, and the picture is not in the piece.`);
        await expect(told(page)).not.toHaveClass(/\brefused\b/);
        await bring(page, TWO, PLAIN);
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(3);
        await expect(told(page)).toHaveText(`"${TWO.name}" has 2 pictures on it that are not played, so they are no part of its music: a part is the music, shown with its cards, and the pictures are not in the piece.`);
        // The three parts are the same music, but for the boards' names: the pictures changed nothing of it.
        const musics = (await api<{ parts: { music: { definition: { title: string } } }[] }>(page, 'piece')).parts.map((p) => ({ ...p.music, definition: { ...p.music.definition, title: '' } }));
        expect(musics[1]).toEqual(musics[0]);
        expect(musics[2]).toEqual(musics[0]);
    });

    test('a device that will not keep the piece: the page says so while it is so, and leaving asks unless the piece is as it was last saved', async ({ page }) => {
        await noStorage(page);
        await open(page);
        await example(page);
        expect(await kept(page)).toEqual({ here: false, onFile: false });
        const notKept = page.locator('.ens-notes .ens-not-kept');
        await expect(notKept).toHaveText('This device is not keeping the piece: its storage is full or switched off. Save before you leave.');
        expect(await page.locator('.ens-notes li').first().evaluate((li) => li.className), 'it is the first thing said of the piece').toBe('ens-not-kept');
        expect(await asks(page)).toBe(true);
        // The page's own question says why, and what to do.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        const ask = page.getByRole('dialog', { name: 'Leave this piece?' });
        await expect(ask.locator('p')).toHaveText('This device could not keep the piece, and it has not been saved. It is lost when you leave. To keep it, stay and press Save.');
        await ask.getByRole('button', { name: 'Stay here' }).click();
        // Saved, there is nothing to lose: nothing is asked, by the browser or by the page, and nothing more to be done
        // is said to be.
        await savePiece(page);
        expect(await kept(page)).toEqual({ here: false, onFile: true });
        expect(await asks(page)).toBe(false);
        await expect(notKept).toHaveCount(0);
        // Changed again, it is said and asked about again, in words that are true of it now.
        await tempo(page, '90');
        await expect(notKept).toBeVisible();
        expect(await asks(page)).toBe(true);
        const question = async (): Promise<string> => {
            await page.getByRole('link', { name: 'Back to the start menu' }).click();
            const words = (await ask.locator('p').textContent())!;
            await ask.getByRole('button', { name: 'Stay here' }).click();
            return words;
        };
        expect(await question()).toBe('This device could not keep the piece, and it has changed since it was last saved. It is lost when you leave. To keep it, stay and press Save.');
        // Put away, it is no longer on show and would be lost all the same: it is asked about by its name, with the way to it.
        await rename(page, 'Monday');
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        await expect(toldStart(page), 'told as it goes').toHaveText('"Monday" is put away. Undo brings it back. This device could not keep "Monday": save it before you leave.');
        await expect(toldStart(page)).toHaveClass(/\brefused\b/);
        await expect(said(page)).toHaveText('A new piece: add a board to begin it. "Monday" is put away. Undo brings it back. This device could not keep "Monday": save it before you leave.');
        expect(await asks(page)).toBe(true);
        expect(await question()).toBe('"Monday" is put away, and this device could not keep it. It is lost when you leave. To keep it, stay, press Undo until it is as you left it, and press Save.');
        // As the words say: Undo, Save, and there is nothing to ask, though another piece is begun after it.
        await page.getByRole('button', { name: 'Undo' }).click();
        await savePiece(page);
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        expect(await asks(page)).toBe(false);
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.waitForURL((url) => url.pathname === '/');
    });

    test('a piece kept on this device that this version cannot read is said, left where it is, and not opened in part', async ({ page }) => {
        await open(page);
        await example(page);
        const later = fileOf((await piece(page))!, { format: 7 });
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEPT, later] as const);
        await open(page, true);
        await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
        await expect(heads(page)).toHaveCount(0);
        await expect(toldStart(page)).toHaveText('The piece kept on this device from last time could not be opened. It was saved by a newer version of SeeSong (a piece file of kind 7; this version reads kind 1). Nothing of it was opened. It is still on this device.');
        await expect(toldStart(page)).toHaveClass(/\brefused\b/);
        expect(await stored(page), 'it is left as it is, for the version that can read it').toBe(later);
        expect(await steps(page)).toEqual({ undo: 0, redo: 0 });
        // A piece made here is kept where it was, and it is put away with the others, whole: it is still on the device, as
        // was said, for the version that can read it, however often this page is come back to and whatever is made on it.
        expect(await aside(page)).toEqual([]);
        await example(page);
        expect(JSON.parse((await stored(page))!).format).toBe(1);
        expect(await aside(page)).toEqual([later]);
        await leaveAndReturn(page);
        await expect(heads(page)).toHaveCount(4);
        await expect(told(page)).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Undo' }), 'it is not a step here: this page cannot show it').toBeDisabled();
        await page.getByRole('button', { name: 'New piece: this one is put away' }).click();
        expect(await aside(page), 'last, where there is always room').toEqual(['Example piece', later]);
        await page.getByRole('button', { name: 'Undo' }).click();
        // A piece kept there with more parts than the page shows is not shown in part either.
        const fruit = (await piece(page))!.parts[3];
        const nine = fileOf({ ...(await piece(page))!, parts: Array.from({ length: 9 }, (_, i) => ({ ...fruit, id: `part-${i + 1}`, name: `Fruit ${i + 1}` })) });
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEPT, nine] as const);
        await open(page, true);
        await expect(heads(page)).toHaveCount(0);
        await expect(toldStart(page)).toHaveText('The piece kept on this device from last time could not be opened. It has 9 parts, and this page takes up to 8 in a piece. Nothing of it was opened. It is still on this device.');
        // Where it cannot be put away it keeps its place, as it was told it would, and the piece made here is the one that is
        // not kept: that is said, and leaving asks.
        await noRoomAside(page);
        await page.addInitScript(() => { (window as any).__full = true; });
        await open(page, true);
        await example(page);
        expect(await stored(page)).toBe(nine);
        await expect(page.locator('.ens-notes .ens-not-kept')).toBeVisible();
        expect(await asks(page)).toBe(true);
    });

    for (const [name, viewport] of [['a computer', COMPUTER], ['a phone', PHONE]] as const) {
        test(`on ${name} New, Open and Save are in the bar with the piece's name, whole in the window and large enough to press; what is told of the file is under the bar`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await open(page);
            await example(page);
            const bar = (await page.locator('.ens-bar').boundingBox())!;
            for (const label of ['New piece: this one is put away', 'Open a saved piece', 'Save the piece as a file']) {
                const box = (await page.getByRole('button', { name: label }).boundingBox())!;
                expect(box.height, label).toBeGreaterThanOrEqual(44);
                expect(box.width, label).toBeGreaterThanOrEqual(44);
                expect(box.x, label).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width, label).toBeLessThanOrEqual(viewport.width);
                expect(box.y + box.height, `${label}: in the bar`).toBeLessThanOrEqual(bar.y + bar.height + 1);
            }
            expect(await page.getByRole('group', { name: 'This piece: save, open and new' }).locator('button').allTextContents()).toEqual(['Save', 'Open', 'New']);
            await savePiece(page);
            const toldBox = (await toldFile(page).boundingBox())!;
            const lanes = (await page.locator('.ens-timeline').boundingBox())!;
            expect(toldBox.y, 'under the bar').toBeGreaterThanOrEqual(bar.y + bar.height - 1);
            expect(toldBox.y + toldBox.height, 'and over the lanes').toBeLessThanOrEqual(lanes.y + 1);
            expect(toldBox.y + toldBox.height, 'in the window').toBeLessThanOrEqual(viewport.height);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        });
    }
});

/**
 * The example a teacher is offered is a song: "Mama don't allow", sixteen bars at 72 for five groups (src/teach/
 * arrangement-song.ts). The tests above are run on the piece of eight beats that was the example before it (`example`
 * puts it under the tile); these are run on what the tile opens for a teacher. What the song's parts play, beat by beat
 * and in sound, is tested on the model (test/unit/arrangement-song.test.ts).
 */
const SONG_TOLD = '"Mama don\'t allow" is open, an example of five parts: the melody, its long notes and the chords go through it twice, claps answer in the first verse, and stamps come in for the second.';
async function song(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
    await expect(heads(page)).toHaveCount(5);
    await api(page, 'ready');
}
/** On to a beat of the piece, a press of Next at a time. */
async function onTo(page: Page, beat: number): Promise<void> {
    for (let i = 0; i < 80 && (await beatLabel(page).textContent()) !== `Beat ${beat} of 64`; i++) await nextBeat(page).click();
    await expect(beatLabel(page)).toHaveText(`Beat ${beat} of 64`);
}

/**
 * How much of what a part on a stave begins with lies under the grip of its handle, as tall as `selector` is: dark dots of
 * the lanes' picture from the beat's edge, which is the grip's middle, to the grip's right side, in px of the page. (At
 * the left of the edge is the time signature.) The stave's own five lines are not counted: a line is dark all the way across.
 * But where the dashed side of the beat's box crosses one there can be a dot (CROSSING). It is asked of a picture with
 * three dots to a pixel: with one, the strokes of a sharp or a rest are too thin to be dark.
 */
const CROSSING = 0.7;
const notesUnder = (page: Page, selector: '.ens-handle-grip' | '.ens-handle') => page.evaluate((what) => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!, on = canvas.getBoundingClientRect(), k = canvas.width / on.width;
    const grip = document.querySelector('.ens-handle-grip')!.getBoundingClientRect(), tall = document.querySelector(what)!.getBoundingClientRect();
    // (Of the whole handle, what is inside the ring round the chosen lane.)
    const [top, foot] = what === '.ens-handle' ? [tall.top + 6, tall.bottom - 6] : [tall.top, tall.bottom];
    const x = Math.round((grip.left + grip.width / 2 - on.left) * k), w = Math.round((grip.width / 2) * k), y = Math.round((top - on.top) * k), h = Math.round((foot - top) * k);
    const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
    let notes = 0;
    for (let row = 0; row < h; row++) {
        let dark = 0;
        for (let i = 4 * row * w; i < 4 * (row + 1) * w; i += 4) if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 110) dark++;
        if (dark < w) notes += dark;
    }
    return notes / k / k;
}, selector);

test.describe('Ensemble: the example is a song', () => {
    test('the Example tile opens "Mama don\'t allow": five groups by name, the melody first, sixteen bars at 72, each shown its own way, and what each does is told', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        expect(await names(page)).toEqual(['Melody', 'Notes', 'Chords', 'Claps', 'Stamps']);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Mama don\'t allow');
        await expect(tempoBox(page)).toHaveValue('72');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 64');
        await expect(said(page)).toHaveText(SONG_TOLD);
        const shown = (await piece(page))!;
        expect([shown.title, shown.tempo, shown.time, shown.countIn, shown.beat, shown.ends]).toEqual(['Mama don\'t allow', 72, 4, 4, true, undefined]);
        expect(shown.parts.map((p) => [p.name, p.entry.at, p.entry.whenShorter, p.shown.as, p.shown.set, p.sound.voice])).toEqual([
            ['Melody', 0, 'ostinato', 'stave', undefined, 'xylophone'], ['Notes', 0, 'ostinato', 'stave', undefined, 'organ'], ['Chords', 0, 'ostinato', 'cards', 'pitch', 'bell'],
            ['Claps', 0, 'once', 'cards', 'rhythm', 'clap'], ['Stamps', 32, 'once', 'line', undefined, 'drum'],
        ]);
        // Its tunes are all in one key: nothing is said against the piece, and no key is offered to try.
        await expect(page.locator('.ens-notes li')).toHaveCount(0);
        await expect(page.getByRole('button', { name: /^Try / })).toHaveCount(0);
        // It is a step like any other: Undo takes it away again, and the tile is there to open it afresh.
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect(heads(page)).toHaveCount(0);
        await song(page);
        expect(await names(page)).toEqual(['Melody', 'Notes', 'Chords', 'Claps', 'Stamps']);
    });

    test('beat by beat: the claps answer where the singing stops, have finished when the second verse starts, and the stamps come in there', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        const now = page.locator('#ens-now li');
        await onTo(page, 1);
        await expect(now).toHaveText(['Melody: G, G, G, G', 'Notes: G, held 2 beats (beat 1 of 2)', 'Chords: Do, held 4 beats (beat 1 of 4)', 'Claps: a rest', 'Stamps: waits to come in on beat 33']);
        // The melody's note that is held over from the third beat into the fourth.
        await onTo(page, 4);
        await expect(now.first()).toHaveText('Melody: G (held on), G, E');
        // Bar two: the note on its first beat, then two claps.
        await onTo(page, 5);
        await expect(now).toHaveText(['Melody: C, a rest', 'Notes: C', 'Chords: Do, held 4 beats (beat 1 of 4)', 'Claps: a rest', 'Stamps: waits to come in on beat 33']);
        await onTo(page, 6);
        await expect(now).toHaveText(['Melody: a rest', 'Notes: a rest', 'Chords: Do, held 4 beats (beat 2 of 4)', 'Claps: Beet', 'Stamps: waits to come in on beat 33']);
        await onTo(page, 7);
        await expect(now.nth(3)).toHaveText('Claps: Beet');
        await onTo(page, 8);
        await expect(now.nth(3)).toHaveText('Claps: a rest');
        // Bar five, where the melody goes on alone over the chords, with its flat.
        await onTo(page, 19);
        await expect(now).toHaveText(['Melody: B♭, B♭, A, A', 'Notes: a rest', 'Chords: Do, held 2 beats (beat 1 of 2)', 'Claps: a rest', 'Stamps: waits to come in on beat 33']);
        // The second verse: the melody, the notes and the chords from their start again, the claps finished, the stamps in.
        await onTo(page, 33);
        await expect(now).toHaveText(['Melody: G, G, G, G', 'Notes: G, held 2 beats (beat 1 of 2)', 'Chords: Do, held 4 beats (beat 1 of 4)', 'Claps: has finished', 'Stamps: a rest']);
        await expect(said(page)).toHaveText('Beat 33 of 64. Melody: G, G, G, G. Notes: G, held 2 beats (beat 1 of 2). Chords: Do, held 4 beats (beat 1 of 4). Claps: has finished. Stamps: a rest.');
        await onTo(page, 38);
        await expect(now).toHaveText(['Melody: a rest', 'Notes: a rest', 'Chords: Do, held 4 beats (beat 2 of 4)', 'Claps: has finished', 'Stamps: a crotchet']);
    });

    test('it is given whole to be heard: a count-in of four and sixty-four beats, five sixths of a second apart', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        await playButton(page).click();
        await expect.poll(async () => (await played(page))?.beats.length ?? 0).toBe(68);
        const heard = (await played(page))!;
        expect(heard.hear).toBeNull();
        expect(heard.beats.map((b) => b.beat)).toEqual(Array.from({ length: 68 }, (_, i) => i - 4));
        const apart = heard.beats.slice(1).map((b, i) => b.at - heard.beats[i].at);
        for (const gap of apart) expect(gap).toBeCloseTo(60 / 72, 3);
        expect(heard.seconds).toBeGreaterThanOrEqual(68 * 60 / 72);
        await playButton(page).click();
        await expect.poll(async () => (await api<{ playing: boolean }>(page, 'playing')).playing).toBe(false);
    });

    test('it is drawn no smaller than its semiquavers can be told apart at: without its melody the same piece is drawn smaller', async ({ page }) => {
        const column = async (): Promise<number> => Math.round((await zoomOf(page)).column);
        const smaller = page.getByRole('button', { name: 'Smaller: more of the piece in the window' }), larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        // Longer than the window at any size, it opens at the smallest it is drawn: for this piece, this.
        expect(await column()).toBe(45);
        await expect(smaller).toHaveAttribute('aria-disabled', 'true');
        await larger.click();
        expect(await column()).toBe(56);
        await smaller.click();
        expect(await column()).toBe(45);
        await expect(smaller).toHaveAttribute('aria-disabled', 'true');
        await headOf(page, 'Melody').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(heads(page)).toHaveCount(4);
        await smaller.click();
        expect(await column()).toBe(36);
        // With the melody back it is drawn as large as that needs again.
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect(heads(page)).toHaveCount(5);
        await expect.poll(column).toBe(45);
    });

    test.describe('what is under the handle of a part that is chosen', () => {
        test.use({ deviceScaleFactor: 3 });

        for (const [where, size] of [['a computer', COMPUTER], ['a phone', PHONE]] as const) {
            test(`the melody chosen on ${where}: its handle hides no part of its first note, and is pressed over the whole of its lane`, async ({ page }) => {
                await page.setViewportSize(size);
                await open(page);
                await song(page);
                await headOf(page, 'Melody').click();
                const handle = page.locator('.ens-handle'), grip = page.locator('.ens-handle-grip'), larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
                await expect(handle).toBeVisible();
                expect(await notesUnder(page, '.ens-handle'), 'as tall as the lane it would lie on half of it').toBeGreaterThan(3 * CROSSING);
                expect(await notesUnder(page, '.ens-handle-grip')).toBeLessThanOrEqual(CROSSING);
                const lane = await cell(page, 0, 0), pressed = (await handle.boundingBox())!, seen = (await grip.boundingBox())!;
                expect([pressed.y, pressed.y + pressed.height].map(Math.round), 'what is pressed').toEqual([lane.top, lane.top + lane.height].map(Math.round));
                expect(seen.height, 'what is seen of it').toBeGreaterThan(lane.height / 3);
                // Under a pointer the grip is wider.
                await handle.hover();
                await expect.poll(async () => (await grip.boundingBox())!.width).toBeGreaterThan(seen.width);
                expect(await notesUnder(page, '.ens-handle-grip'), 'under a pointer').toBeLessThanOrEqual(CROSSING);
                for (let i = 0; i < 3; i++) { await larger.click(); expect(await notesUnder(page, '.ens-handle-grip'), `${i + 1} larger`).toBeLessThanOrEqual(CROSSING); }
                // The lane under it is a tune of whole beats, whose first note is in the middle of its box: its handle is as tall as the lane but for 6 px at each end.
                await headOf(page, 'Notes').click();
                await expect.poll(async () => { const long = await cell(page, 1, 0), box = (await grip.boundingBox())!; return [box.y - long.top, long.top + long.height - box.y - box.height].map(Math.round); }).toEqual([6, 6]);
                expect(await notesUnder(page, '.ens-handle-grip')).toBeLessThanOrEqual(CROSSING);
            });
        }

        // As small as a tune in semiquavers is drawn, each of these has something of its own under a handle as tall as its lane.
        for (const [what, first] of [
            ['a low note', '1:1 1:1 2:1 1:1'], ['a high one, its stem down', "1':1 7:1 1':1 7:1"], ['a dotted quaver', '5:3 6:1'],
            ['a flat', 'b7:1 b7:1 6:1 6:1'], ['a sharp', '#4:1 4:1 5:1 5:1'], ['a semiquaver\'s rest', '-:1 5:1 5:1 5:1'],
        ] as const) {
            test(`a tune that begins with ${what}, as small as it goes: its handle hides no part of that`, async ({ page }) => {
                await page.setViewportSize(COMPUTER);
                await open(page);
                await song(page);
                const crotchet = { degree: 3, beats: 1 };
                await api(page, 'put', pieceOf(brokenTune([first, crotchet, crotchet, crotchet, '5:1 5:1 5:1 5:1', 3])));
                await expect(heads(page)).toHaveCount(1);
                const smaller = page.getByRole('button', { name: 'Smaller: more of the piece in the window' }), handle = page.locator('.ens-handle');
                for (let i = 0; i < 8 && (await smaller.getAttribute('aria-disabled')) !== 'true'; i++) await smaller.click();
                expect(Math.round((await zoomOf(page)).column)).toBe(45);
                await headOf(page, 'Tune').click();
                await expect(handle).toBeVisible();
                expect(await notesUnder(page, '.ens-handle'), 'as tall as the lane').toBeGreaterThan(3 * CROSSING);
                expect(await notesUnder(page, '.ens-handle-grip')).toBeLessThanOrEqual(CROSSING);
                expect((await page.locator('.ens-handle-grip').boundingBox())!.height, 'what is seen of it').toBeGreaterThan(18);
            });
        }

        test('a tune that begins with a crotchet, and has its semiquavers later: its handle is as tall as its lane', async ({ page }) => {
            await page.setViewportSize(COMPUTER);
            await open(page);
            await song(page);
            const crotchet = { degree: 3, beats: 1 };
            await api(page, 'put', pieceOf(brokenTune([crotchet, '5:1 5:1 5:1 5:1', crotchet, crotchet, crotchet, 3])));
            await expect(heads(page)).toHaveCount(1);
            await headOf(page, 'Tune').click();
            await expect(page.locator('.ens-handle')).toBeVisible();
            const lane = await cell(page, 0, 0), grip = (await page.locator('.ens-handle-grip').boundingBox())!;
            expect([grip.y - lane.top, lane.top + lane.height - grip.y - grip.height].map(Math.round)).toEqual([6, 6]);
            expect(await notesUnder(page, '.ens-handle-grip')).toBeLessThanOrEqual(CROSSING);
        });
    });

    test('the melody is a part like any other: its settings offer the stave and no cards, its sound can be changed, and it is heard alone', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        await headOf(page, 'Melody').click();
        await expect(inspector(page).getByRole('heading', { name: 'Melody' })).toBeVisible();
        await inspector(page).getByRole('button', { name: 'Settings: name, look and sound' }).click();
        const shown = field(page, 'Shown as'), sound = field(page, 'Sound');
        await expect(shown.locator('option')).toHaveText(['The stave']);
        await expect(sound.locator('option')).toHaveText(['Bell', 'Xylophone', 'Soft organ (held)']);
        await sound.selectOption({ label: 'Soft organ (held)' });
        expect((await piece(page))!.parts[0].sound.voice).toBe('organ');
        // With no click under it: each beat it sings in is heard, and those it rests in are silent.
        await api(page, 'put', { ...(await piece(page))!, beat: false });
        await field(page, 'Listen to').selectOption({ label: 'This part alone' });
        await playButton(page).click();
        await expect.poll(async () => (await played(page))?.beats.length ?? 0).toBe(68);
        const { beats } = (await played(page))! as unknown as { beats: { beat: number; peak: number }[] };
        const loud = (b: number) => beats.find((x) => x.beat === b)!.peak;
        expect((await played(page))!.hear).toEqual({ only: 'part-1' });
        for (const b of [0, 1, 2, 3, 4, 15, 18, 19, 32]) expect(loud(b), `beat ${b + 1}`).toBeGreaterThan(0.05);
        for (const b of [5, 6, 7, 13, 14, 29]) expect(loud(b), `beat ${b + 1}`).toBeLessThan(0.001);
        await playButton(page).click();
    });

    for (const size of [PHONE, { width: 320, height: 640 }]) {
        test(`on a phone ${size.width} wide the song's page does not scroll sideways, each lane is named whole on one line, and Play can be pressed`, async ({ page }) => {
            await page.setViewportSize(size);
            await open(page);
            await song(page);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
            const lines = await page.locator('.ens-head-name').evaluateAll((all) => all.map((name) => {
                const range = document.createRange();
                range.selectNodeContents(name);
                return [name.textContent, new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size, name.scrollWidth <= name.clientWidth];
            }));
            expect(lines).toEqual([['Melody', 1, true], ['Notes', 1, true], ['Chords', 1, true], ['Claps', 1, true], ['Stamps', 1, true]]);
            const play = (await playButton(page).boundingBox())!;
            expect(play.width).toBeGreaterThanOrEqual(44);
            expect(play.height).toBeGreaterThanOrEqual(44);
            expect(play.x + play.width).toBeLessThanOrEqual(size.width);
        });
    }

    test('saved, the song is a file under its own name; opened again on a page that has nothing, it is the same piece', async ({ page }) => {
        await page.setViewportSize(COMPUTER);
        await open(page);
        await song(page);
        const before = (await piece(page))!;
        const file = await captureDownload(page, () => saveButton(page).click());
        expect(file.name).toBe('Mama don\'t allow.seesong-piece.json');
        const text = file.buffer.toString('utf8');
        expect(JSON.parse(text).piece).toMatchObject({ title: 'Mama don\'t allow', tempo: 72 });
        await open(page);
        await expect(heads(page)).toHaveCount(0);
        await page.locator('#ens input[type=file]:not([multiple])').setInputFiles([{ name: file.name, mimeType: 'application/json', buffer: Buffer.from(text) }]);
        await expect(heads(page)).toHaveCount(5);
        await expect(said(page)).toHaveText('"Mama don\'t allow" is open.');
        expect(await piece(page)).toEqual(before);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 64');
    });
});
