// A piece on paper, by Export on the Ensemble page: the score and each group's own pages, as a PDF. (src/ensemble/paper.ts
// sets the sheets out and draws them, src/ensemble/make-paper.ts makes the file of them, src/ensemble/pdf-file.ts writes it.)
//
// A file is made here as a teacher makes it, with a press, and then read back: the paper of each page, where its picture
// lies on it, and every dot of that picture against the page as the app draws it without making a file. Where everything
// is on a sheet is checked in test/unit/ensemble-paper.test.ts.
//
// What is proved here is done in a real browser on a built copy of the app. No page here is printed, or looked at by a person.
import type { Page } from '@playwright/test';
import { change, close, downloads, example, foot, heads, made, makerHeld, offer, openSheet, partId, PAUSE, sheet, stop } from './support/export-sheet';
import { expectedKind } from './support/exports';
import { paperSize, readPapers, type PdfPaper } from './support/pdf';
import { expect, test } from './support/test';

/** A sheet's picture, in pixels: 288 to the inch, the score's sheet the wide way up and a part's the tall way. */
const SCORE = { width: 3369, height: 2382 }, PART = { width: 2382, height: 3369 };
/** A page of A4, the way up its picture is, with that one picture over the whole of it: not turned or stretched, and to within a tenth of a point of each edge. */
function expectSheet(paper: PdfPaper, pixels: typeof SCORE, what: string): void {
    expect(paperSize(paper), `${what}: A4, the way up its picture is`).toBe(pixels.width > pixels.height ? '841.89 x 595.28 pt' : '595.28 x 841.89 pt');
    expect(paper.rotate, `${what}: the page is not turned`).toBe(0);
    expect(paper.pictures.map(({ width, height, upright }) => ({ width, height, upright })), `${what}: one picture`).toEqual([{ ...pixels, upright: true }]);
    const [{ x, y, w, h }] = paper.pictures;
    for (const from of [x, y, x + w - paper.width, y + h - paper.height]) expect(Math.abs(from), `${what}: it goes to the paper's edges`).toBeLessThan(0.1);
    expect(w / h, `${what}: it is not stretched`).toBeCloseTo(pixels.width / pixels.height, 4);
}

/** A page's picture as it lies in the file. */
interface Pressed { readonly width: number; readonly height: number; readonly filter: string; readonly data: Buffer }
/** Every page's picture in a PDF, in the order they come, with its bytes as they are packed. */
function picturesIn(pdf: Buffer): Pressed[] {
    const out: Pressed[] = [];
    for (const m of pdf.toString('latin1').matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+) [^>]*\/Filter \/(\w+) \/Length (\d+) >>\nstream\n/g)) {
        const at = m.index + m[0].length;
        out.push({ width: Number(m[1]), height: Number(m[2]), filter: m[3], data: pdf.subarray(at, at + Number(m[4])) });
    }
    return out;
}
/** What a PDF says that it is called: whoever opens it sees it at the top of the window, and a reader is told it. */
const titleOf = (pdf: Buffer): string => Buffer.from(/\/Title <FEFF([0-9a-f]*)>/.exec(pdf.toString('latin1'))![1], 'hex').swap16().toString('utf16le');
/** How a file's pages are beside the same pages drawn by the app. */
interface Beside {
    /** The most that any dot of the page differs by, in any of its three colours; and how near the two are, in decibels (0 where they are the same). */
    readonly most: number;
    readonly psnr: number;
    /** How much of the page is not white; and how many dots are white from each edge of it to the first that is not: left, top, right, bottom. */
    readonly ink: number;
    readonly free: readonly [left: number, top: number, right: number, bottom: number];
}
/** Put a file's pages beside the app's own drawing of them: of one part's pages, by its id, or (null) of the whole piece's. */
const beside = (page: Page, pictures: readonly Pressed[], of: string | null): Promise<Beside[]> => page.evaluate(async ({ pictures, of }) => {
    const drawn: string[] = await (window as any).__seesongTest.ensemble.paper(of);
    if (drawn.length !== pictures.length) throw new Error(`${pictures.length} pages in the file, and ${drawn.length} drawn`);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const read = async (blob: Blob, size: { width: number; height: number }): Promise<Uint8ClampedArray> => {
        const image = await createImageBitmap(blob);
        if (image.width !== size.width || image.height !== size.height) throw new Error(`a picture of ${image.width} x ${image.height}, and not of ${size.width} x ${size.height}`);
        canvas.width = image.width; canvas.height = image.height;
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const out = [];
    for (const [i, p] of pictures.entries()) {
        const want = await read(await (await fetch(drawn[i])).blob(), p), packed = new Blob([Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0))]);
        // As a PDF's reader has them: three bytes a dot, or a JPEG, which comes out with four.
        const plain = p.filter === 'FlateDecode', step = plain ? 3 : 4;
        const got = plain ? new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : await read(packed, p);
        const dots = p.width * p.height;
        if (got.length !== dots * step) throw new Error(`${got.length} bytes for ${dots} dots`);
        let most = 0, sum = 0, ink = 0, left = p.width, top = p.height, right = -1, bottom = -1;
        for (let d = 0; d < dots; d++) {
            let white = true;
            for (let c = 0; c < 3; c++) {
                const g = got[d * step + c], by = Math.abs(g - want[d * 4 + c]);
                if (by > most) most = by;
                sum += by * by;
                if (g < 250) white = false;
            }
            if (white) continue;
            const x = d % p.width, y = Math.floor(d / p.width);
            ink++;
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
        }
        const free: [number, number, number, number] = [left, top, p.width - 1 - right, p.height - 1 - bottom];
        out.push({ most, psnr: sum === 0 ? 0 : 10 * Math.log10((255 * 255) / (sum / (3 * dots))), ink: ink / dots, free });
    }
    return out;
}, { pictures: pictures.map((p) => ({ ...p, data: p.data.toString('base64') })), of });

/**
 * The browser takes the first of a sheet that it is given to pack, and gives nothing back until it is let go, as a slow
 * one may for a second. The file after that one is made as ever. `takes` is how many pieces it has been given for the first.
 */
const holdPacking = (page: Page) => page.addInitScript(() => {
    const w = window as any, Real = w.CompressionStream;
    w.__takes = 0;
    const held = new Promise<void>((give) => { w.__letGo = give; });
    w.CompressionStream = function (kind: string) {
        const real = new Real(kind);
        if (w.__held) return real;
        w.__held = true;
        const gate = new TransformStream({ async transform(piece, on) { w.__takes++; await held; on.enqueue(piece); } });
        return { writable: gate.writable, readable: gate.readable.pipeThrough(real) };
    };
});
const takes = (page: Page): Promise<number> => page.evaluate(() => (window as any).__takes);

test.describe('a piece on paper, made and read back @ensemble-paper', () => {
    test.beforeEach(({ context }) => { context.setDefaultTimeout(30_000); });

    test('the whole piece: the score the wide way up and then each part\'s own page, on A4, each dot of them as the app draws it @smoke', async ({ page }) => {
        await example(page);
        await openSheet(page);
        const { name, bytes } = await made(page, 'All the parts', 'PDF');
        expect(name).toBe('Example piece.pdf');
        await expect(foot(page)).toHaveText('Saved in this device\'s downloads as "Example piece.pdf". 5 pages of A4: the score first, and then each part.');
        await expect(offer(page, 'All the parts', 'PDF')).toHaveClass(/\bsaved\b/);

        const papers = await readPapers(bytes);
        expect(papers).toHaveLength(5);
        for (const [i, paper] of papers.entries()) expectSheet(paper, i === 0 ? SCORE : PART, `page ${i + 1}`);
        expect(titleOf(bytes)).toBe('Example piece');

        const pictures = picturesIn(bytes);
        expect(pictures.map((p) => p.filter)).toEqual(Array(5).fill('FlateDecode'));
        const pages = await beside(page, pictures, null);
        expect(pages.map((p) => p.most), 'every dot of every page').toEqual([0, 0, 0, 0, 0]);
        for (const [i, p] of pages.entries()) expect(p.ink, `page ${i + 1} is not an empty one`).toBeGreaterThan(0.1);
        // Each fills its paper, and no more: the free edge, 38 of the page's pixels at three dots to one, is what is left at either side, and is left at the top and the foot.
        for (const [i, { free: [left, top, right, bottom] }] of pages.entries()) {
            expect([left, right], `page ${i + 1}, from side to side`).toEqual([114, 114]);
            expect(Math.min(top, bottom), `page ${i + 1}, at its top and its foot`).toBeGreaterThanOrEqual(114);
        }
    });

    test('the white paper that a stave is written on has four round corners, and so has a rhythm\'s line', async ({ page }) => {
        await example(page);
        for (const [name, part] of [['Drum', 'part-1'], ['Tune', 'part-2']]) {
            const corners = await page.evaluate(async (of) => {
                const [sheet]: string[] = await (window as any).__seesongTest.ensemble.paper(of), image = await createImageBitmap(await (await fetch(sheet)).blob());
                const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
                canvas.width = image.width; canvas.height = image.height;
                ctx.drawImage(image, 0, 0);
                const { data } = ctx.getImageData(0, 0, image.width, image.height), dot = (x: number, y: number) => data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3).join();
                // Down the left of the sheet, just inside its free edge: the heading, a gap, the first line's ruler, its lane, a gap.
                const ruler = '241,238,251', white = '255,255,255', inside = 114 + 2;
                let y = 0;
                while (dot(inside, y) !== ruler) y++;
                while (dot(inside, y) === ruler) y++;
                const lane = y;
                while (dot(inside, y) !== white) y++;
                // The paper in that lane: from the lane's edges in to the first white, across its middle and down it.
                const middle = Math.round((lane + y) / 2);
                let left = inside, right = image.width - 1 - inside, top = lane, foot = y - 1;
                while (dot(left, middle) !== white) left++;
                while (dot(right, middle) !== white) right--;
                const across = Math.round((left + right) / 2);
                while (dot(across, top) !== white) top++;
                while (dot(across, foot) !== white) foot--;
                return [[left, top, 1, 1], [right, top, -1, 1], [left, foot, 1, -1], [right, foot, -1, -1]].map(([x, at, dx, dy]) => [4, 30].map((by) => (dot(x + dx * by, at + dy * by) === white ? 'paper' : 'lane')));
            }, part);
            expect(corners, `${name}: four dots in from each corner, and thirty`).toEqual(Array(4).fill(['lane', 'paper']));
        }
    });

    test('a group\'s own page is one file, and the same page as in the piece\'s; made after a change, it is of the piece as it is now', async ({ page }) => {
        await example(page);
        await openSheet(page);
        const whole = picturesIn((await made(page, 'All the parts', 'PDF')).bytes);
        await page.waitForTimeout(PAUSE);
        for (const [i, part] of ['Drum', 'Tune', 'Bells', 'Fruit'].entries()) {
            const { name, bytes } = await made(page, part, 'PDF');
            expect(name).toBe(`Example piece - ${part}.pdf`);
            await expect(foot(page)).toHaveText(`Saved in this device's downloads as "Example piece - ${part}.pdf". 1 page of A4.`);
            const papers = await readPapers(bytes);
            expect(papers).toHaveLength(1);
            expectSheet(papers[0], PART, part);
            expect(titleOf(bytes)).toBe(`Example piece - ${part}`);
            expect(picturesIn(bytes)[0].data.equals(whole[i + 1].data), `${part}: the same page`).toBe(true);
        }
        await close(page).click();
        const tempo = page.getByLabel('Tempo', { exact: true });
        await tempo.fill('96');
        await tempo.press('Enter');
        await openSheet(page);
        const after = picturesIn((await made(page, 'Drum', 'PDF')).bytes);
        expect(after[0].data.equals(whole[1].data), 'another tempo is written on it').toBe(false);
        expect((await beside(page, after, await partId(page, 'Drum'))).map((p) => p.most)).toEqual([0]);
    });

    test('a piece of one part is that part\'s own page, and has no score', async ({ page }) => {
        await example(page);
        await change(page, 'return { ...arr, parts: arr.parts.slice(1, 2) };');
        await expect(heads(page)).toHaveCount(1);
        await openSheet(page);
        const { name, bytes } = await made(page, 'Tune', 'PDF');
        expect(name).toBe('Example piece.pdf');
        await expect(foot(page)).toHaveText('Saved in this device\'s downloads as "Example piece.pdf". 1 page of A4.');
        const papers = await readPapers(bytes);
        expect(papers).toHaveLength(1);
        expectSheet(papers[0], PART, 'its page');
        expect((await beside(page, picturesIn(bytes), await partId(page, 'Tune'))).map((p) => p.most)).toEqual([0]);
    });

    test('the song an empty page offers comes to seven pages: a score of two, and one for each of its five groups', async ({ page }) => {
        await page.goto('/ensemble/');
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
        await expect(heads(page)).toHaveCount(5);
        await openSheet(page);
        const { name, bytes } = await made(page, 'All the parts', 'PDF');
        expect(name).toBe('Mama don\'t allow.pdf');
        await expect(foot(page)).toHaveText('Saved in this device\'s downloads as "Mama don\'t allow.pdf". 7 pages of A4: the score first, and then each part.');
        expect((await readPapers(bytes)).map((p) => (p.width > p.height ? 'wide' : 'tall'))).toEqual(['wide', 'wide', 'tall', 'tall', 'tall', 'tall', 'tall']);
    });

    test('a browser with nothing to pack a picture with makes a JPEG of each page, and no eye would tell it from the sheet', async ({ page }) => {
        await page.addInitScript(() => { delete (window as any).CompressionStream; });
        await example(page);
        await openSheet(page);
        const { bytes } = await made(page, 'All the parts', 'PDF');
        const papers = await readPapers(bytes);
        expect(papers).toHaveLength(5);
        for (const [i, paper] of papers.entries()) expectSheet(paper, i === 0 ? SCORE : PART, `page ${i + 1}`);
        const pictures = picturesIn(bytes);
        expect(pictures.map((p) => p.filter)).toEqual(Array(5).fill('DCTDecode'));
        // (Measured in Chromium: 45.6 decibels for the score, and 48.9 to 50.9 for the parts' pages.)
        for (const [i, p] of (await beside(page, pictures, null)).entries()) expect(p.psnr, `page ${i + 1}`).toBeGreaterThan(42);
    });

    test('a PDF needs nothing more fetched once the sheet is open: it is made with the connection gone', async ({ page }) => {
        await example(page);
        await openSheet(page);
        await page.waitForLoadState('networkidle');
        await page.context().setOffline(true);
        const asked: string[] = [];
        page.on('request', (request) => { if (!request.url().startsWith('blob:')) asked.push(request.url()); });
        expect((await made(page, 'All the parts', 'PDF')).name).toBe('Example piece.pdf');
        expect(asked).toEqual([]);
    });

    test('how much of it is done is shown page by page; and the canvas its pages were drawn on is given back, all the room of it', async ({ page }) => {
        await page.addInitScript(() => {
            const make = document.createElement, all: HTMLCanvasElement[] = (window as any).__canvases = [];
            document.createElement = function (this: Document, ...of: [string]) { const el = make.apply(this, of); if (el instanceof HTMLCanvasElement) all.push(el); return el; } as typeof make;
        });
        await example(page);
        await openSheet(page);
        const before: number = await sheet(page).locator('progress').evaluate((bar: HTMLProgressElement) => {
            const w = window as any, seen: number[] = w.__done = [];
            new MutationObserver(() => { if (bar.hasAttribute('value')) seen.push(Math.round(bar.value * 100)); }).observe(bar, { attributes: true, attributeFilter: ['value'] });
            return w.__canvases.length;
        });
        await made(page, 'All the parts', 'PDF');
        await expect(stop(page)).toBeHidden();
        expect(await page.evaluate(() => (window as any).__done)).toEqual([20, 40, 60, 80, 100]);
        expect(await page.evaluate((n) => (window as any).__canvases.slice(n).map((c: HTMLCanvasElement) => [c.width, c.height]), before), 'one, and nothing is left on it').toEqual([[0, 0]]);
    });

    test('Stop is answered at once, though the browser is in the middle of a page; what is pressed next is made meanwhile, and nothing comes of what was stopped', async ({ page }) => {
        await holdPacking(page);
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const whole = offer(page, 'All the parts', 'PDF');
        await whole.click();
        await expect.poll(() => takes(page)).toBe(1);
        await expect(whole).toHaveAttribute('aria-description', 'Being made');
        await expect(sheet(page).locator('.ens-export-name')).toHaveText('Example piece.pdf');
        await stop(page).click();
        await expect(foot(page)).toHaveText('Stopped: "Example piece.pdf" was not saved.');
        await expect(stop(page)).toBeHidden();
        await expect(whole).toBeFocused();
        await expect(whole).toHaveAttribute('aria-description', '');
        // The browser has the first one's page still. The next does not wait for it, and is not let go with it.
        await offer(page, 'Drum', 'PDF').click();
        await expect.poll(() => got).toEqual(['Example piece - Drum.pdf']);
        const saved = 'Saved in this device\'s downloads as "Example piece - Drum.pdf". 1 page of A4.';
        await expect(foot(page)).toHaveText(saved);
        await page.evaluate(() => (window as any).__letGo());
        await page.waitForTimeout(1500);
        expect(await takes(page), 'nothing more of the first is worked on').toBe(1);
        expect(got).toHaveLength(1);
        await expect(foot(page)).toHaveText(saved);
        await expect(whole).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
        // It can be made after that as before.
        await whole.click();
        await expect.poll(() => got).toEqual(['Example piece - Drum.pdf', 'Example piece.pdf']);
    });

    for (const [how, own] of [['as this browser packs it', true], ['by one that packs all it is given before anything else may happen', false]] as const) {
        test(`a page is packed a strip at a time, ${how}: Stop pressed meanwhile is answered before half of the page is done, and no more of it is`, async ({ page }) => {
            await page.addInitScript((own) => {
                const w = window as any, Real = w.CompressionStream;
                w.__packed = 0;
                w.CompressionStream = function (kind: string) {
                    const count = (piece: Uint8Array) => {
                        // Stop is pressed as soon as there is a turn for it, once the first strip has been taken.
                        if (w.__packed === 0) setTimeout(() => { (document.querySelector('.ens-export-doing button') as HTMLElement).click(); w.__stoppedAt = w.__packed; }, 0);
                        w.__packed += piece.length;
                    };
                    const real = new Real(kind);
                    if (!own) return { writable: new WritableStream({ write: count }), readable: real.readable };
                    const counted = new TransformStream({ transform(piece, on) { count(piece); on.enqueue(piece); } });
                    return { writable: counted.writable, readable: counted.readable.pipeThrough(real) };
                };
            }, own);
            await example(page);
            const got = downloads(page);
            await openSheet(page);
            await offer(page, 'All the parts', 'PDF').click();
            await expect(foot(page)).toHaveText('Stopped: "Example piece.pdf" was not saved.');
            await page.waitForTimeout(700);
            const { at, packed } = await page.evaluate(() => ({ at: (window as any).__stoppedAt as number, packed: (window as any).__packed as number }));
            // The score's page is the first, and there are four more.
            const sheet = SCORE.width * SCORE.height * 3;
            expect(at / sheet).toBeLessThan(0.5);
            expect((packed - at) / sheet, 'no more than the strip that it had').toBeLessThan(0.15);
            expect(got).toEqual([]);
        });
    }

    test('pressed among videos, pages are made in their turn, a file at a time; one that waits is taken out by a second press', async ({ page }) => {
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const kind = await expectedKind(page, { sound: true }), letGo = await makerHeld(page);
        const [score, tune, bells] = [offer(page, 'All the parts', 'PDF'), offer(page, 'Tune', 'PDF'), offer(page, 'Bells', 'PDF')];
        await offer(page, 'Drum', 'Alone').click();
        for (const tile of [score, tune, bells]) {
            await tile.click();
            await expect(tile).toHaveAttribute('aria-description', 'Waiting. Pressed again, it is taken out.');
        }
        await expect(sheet(page).getByRole('status')).toHaveText('"Example piece - Bells.pdf" waits its turn.');
        await page.waitForTimeout(PAUSE);
        await tune.click();
        await expect(sheet(page).getByRole('status')).toHaveText('"Example piece - Tune.pdf" is taken out.');
        letGo();
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece - Drum alone.${kind}`, 'Example piece.pdf', 'Example piece - Bells.pdf']);
        await expect(stop(page)).toBeHidden();
        await expect(tune).not.toHaveClass(/\bsaved\b/);
    });

    test('a browser that can make no video makes the pages all the same', async ({ page }) => {
        await page.addInitScript(() => { delete (window as any).VideoEncoder; });
        await example(page);
        await openSheet(page);
        await expect(foot(page)).toHaveText('This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer.');
        expect((await made(page, 'Bells', 'PDF')).name).toBe('Example piece - Bells.pdf');
        await expect(foot(page)).toHaveText('Saved in this device\'s downloads as "Example piece - Bells.pdf". 1 page of A4.');
        await expect(foot(page)).not.toHaveClass(/\brefused\b/);
        await expect(offer(page, 'Bells', 'Alone')).toHaveAttribute('aria-disabled', 'true');
    });
});

test.describe('a browser that is slow to say that it can make no video @ensemble-paper', () => {
    test('what a file was saved as stays told when that is known, and every video\'s tile is off from then on', async ({ page }) => {
        // It is asked as the sheet opens, and answers only when the test says so.
        await page.addInitScript(() => {
            const answered = new Promise<void>((resolve) => { (window as any).__answer = resolve; });
            (window as any).VideoEncoder.isConfigSupported = async () => { await answered; return { supported: false }; };
        });
        await example(page);
        await openSheet(page);
        const alone = offer(page, 'Bells', 'Alone'), saved = 'Saved in this device\'s downloads as "Example piece - Bells.pdf". 1 page of A4.';
        await made(page, 'Bells', 'PDF');
        await expect(foot(page)).toHaveText(saved);
        await expect(alone).toHaveAttribute('aria-disabled', 'false');
        await page.evaluate(() => { (window as any).__answer(); });
        await expect(alone).toHaveAttribute('aria-disabled', 'true');
        await expect(foot(page)).toHaveText(saved);
        await expect(foot(page)).not.toHaveClass(/\brefused\b/);
        // Why it is off is told when it is pressed.
        await alone.click({ force: true });
        await expect(foot(page)).toHaveText('This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer.');
        await expect(foot(page)).toHaveClass(/\brefused\b/);
    });
});

test.describe('pages that cannot be made @ensemble-paper', () => {
    test.beforeEach(({ context }) => { context.setDefaultTimeout(30_000); });
    const NO_PICTURE = 'A picture could not be fetched, so no PDF was made. Check the connection and try again.';
    const NOT_MADE = 'The PDF could not be made, so nothing was saved. Press Save, load this page again, and try once more.';
    /** What the page warns of itself, in its first few words. */
    const warnings = (page: Page, letters: number): string[] => {
        const out: string[] = [];
        page.on('console', (message) => { if (message.type() === 'warning' && message.text().startsWith('[ensemble]')) out.push(message.text().slice(0, letters)); });
        return out;
    };

    test('a card that could not be fetched is not left out of a page without a word: none is made that has it, and why is said', async ({ page }) => {
        // The fruit's cards do not come, on the page or after.
        const CARDS = /\/(beet|cherry|shh|avocado)(-[a-z]+)*-[\w-]{8}\.jpg$/;
        await page.route(CARDS, (route) => route.abort());
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        for (const whose of ['All the parts', 'Fruit']) {
            await offer(page, whose, 'PDF').click();
            await expect(foot(page)).toHaveText(NO_PICTURE);
            await expect(foot(page)).toHaveClass(/\brefused\b/);
            await expect(stop(page)).toBeHidden();
        }
        // A part whose own cards are there has its page all the same.
        await offer(page, 'Bells', 'PDF').click();
        await expect.poll(() => got).toEqual(['Example piece - Bells.pdf']);
        // Once the cards can come, the same press makes the file, as the words say: they are asked for again.
        await page.unroute(CARDS);
        await offer(page, 'All the parts', 'PDF').click();
        await expect.poll(() => got).toEqual(['Example piece - Bells.pdf', 'Example piece.pdf']);
    });

    for (const picture of ['everyone', 'tempo']) {
        test(`nor is the page's own picture that a sheet has at its top: ${picture}`, async ({ page }) => {
            const FILE = new RegExp(`/${picture}-[\\w-]{8}\\.png$`);
            await page.route(FILE, (route) => route.abort());
            await example(page);
            const got = downloads(page);
            await openSheet(page);
            const whole = offer(page, 'All the parts', 'PDF');
            await whole.click();
            await expect(foot(page)).toHaveText(NO_PICTURE);
            await page.unroute(FILE);
            await page.waitForTimeout(PAUSE);
            await whole.click();
            await expect.poll(() => got).toEqual(['Example piece.pdf']);
        });
    }

    test('a part that cannot be shown as it is set has no page and is in no score, which says why; the others have theirs', async ({ page }) => {
        await example(page);
        await change(page, 'return { ...arr, parts: arr.parts.map((p) => (p.name === "Tune" ? { ...p, shown: { as: "cards", set: "rhythm" } } : p)) };');
        const got = downloads(page);
        await openSheet(page);
        for (const whose of ['All the parts', 'Tune']) {
            const tile = offer(page, whose, 'PDF');
            await expect(tile).toHaveAttribute('aria-disabled', 'true');
            await tile.click({ force: true });
            await expect(foot(page)).toHaveText('"Tune" is a tune, and these cards are not for a tune.');
            await expect(foot(page)).toHaveClass(/\brefused\b/);
            await expect(stop(page)).toBeHidden();
        }
        await offer(page, 'Drum', 'PDF').click();
        await expect.poll(() => got).toEqual(['Example piece - Drum.pdf']);
    });

    test('whatever goes wrong as a PDF is made is told, and the tile can be pressed again', async ({ page }) => {
        // The browser has no room to read a page back, say: a fault that nothing here expects.
        await page.addInitScript(() => {
            const read = CanvasRenderingContext2D.prototype.getImageData;
            CanvasRenderingContext2D.prototype.getImageData = function (this: CanvasRenderingContext2D, ...of: [number, number, number, number]) {
                if (this.canvas.width > 2000 && !(window as any).__room) throw new Error('no room');
                return read.apply(this, of);
            };
        });
        const warned = warnings(page, 37);
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const drum = offer(page, 'Drum', 'PDF');
        await drum.click();
        await expect(foot(page)).toHaveText(NOT_MADE);
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(stop(page)).toBeHidden();
        await expect(drum).toHaveAttribute('aria-description', '');
        expect(warned).toEqual(['[ensemble] a PDF could not be made: E']);
        await page.evaluate(() => { (window as any).__room = true; });
        await page.waitForTimeout(PAUSE);
        expect(got).toEqual([]);
        await drum.click();
        await expect.poll(() => got).toEqual(['Example piece - Drum.pdf']);
    });

    test('a PDF that the device will not take is told of as well, and its tile is not marked as saved', async ({ page }) => {
        const warned = warnings(page, 33);
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        await page.evaluate(() => { URL.createObjectURL = () => { throw new Error('no room'); }; });
        const drum = offer(page, 'Drum', 'PDF');
        await drum.click();
        await expect(foot(page)).toHaveText(NOT_MADE);
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(drum).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
        expect(warned, 'it was made, and not saved').toEqual(['[ensemble] a PDF was not saved: E']);
        await page.waitForTimeout(700);
        expect(got).toEqual([]);
    });
});
