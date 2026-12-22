// See it on the stave: a board of cards made in Pitch's Create, shown on a treble stave over the video's page
// (docs/cohesion.md, stage C). Read-only: the board's own notes, each as long as its card is held, in the key chosen for
// the video's sound. A board has no bars, so the stave has no time signature and no bar lines. Where the stave cannot
// write the key, the button asks "Why not on the stave?" and answers in musical words; nothing is put in its place.
//
// What the stave writes for a board is tested without a browser in test/unit/board-stave.test.ts, and a stave with no
// bars in test/unit/stave-free.test.ts. These tests are the page: the button beside Key, the view as it opens, reads
// out, fits its room and closes, each kind of card, each key, and that nothing of the board or its video is changed.

import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { openAudio, setAudio } from './support/audio';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { BELLS, BOARD, BOARD_BEATS, HAND_SIGNS, WRITTEN_NOTES, makeCardsVideo, makeTheBoard, place, startCards } from './support/bells';
import { makeVideo as makeStaveVideo, startMaking as startStave, writeTheFixture } from './support/stave';
import { STAVE_PAGE, bellColourOf, boxLeft, freeLinesOf, staveTop, stepY } from '../../src/notation/stave-board';
import { sceneUpTo, staveScene } from '../../src/notation/stave-page';
import { boardOnStave, boardSummary, noteWords, type BoardOnStave } from '../../src/teach/board-stave';
import { expect, test } from './support/test';

type Read = Extract<BoardOnStave, { ok: true }>;
const EVENTS = BOARD.map((c, i) => ({ id: `card-${i + 1}`, degree: c.degree, octave: c.octave, beats: c.beats }));
/** The board as the stave should write it, worked out here from its music. */
function reading(tonic: number, look: { keyed: boolean; colours?: boolean }): Read {
    const r = boardOnStave({ tonic, events: EVENTS }, look);
    if (r.ok === false) throw new Error(r.why);
    return r;
}
const TAIL = ' A board of cards has no bars, so the stave has no time signature and no bar lines, and a note held over the end of a line is tied.';

const open = (page: Page) => page.locator('#stave-view-open');
const why = (page: Page) => page.locator('#stave-view-why');
const view = (page: Page) => page.getByRole('dialog', { name: 'Your board on the stave' });
const summary = (page: Page) => page.locator('#stave-view-summary');
const notes = (page: Page) => page.locator('#stave-view-notes li');

interface Shown { readonly perLine: number; readonly lines: number; readonly room: number; readonly w: number; readonly h: number; readonly cssW: number; readonly data: Buffer }
/** The view's canvas: the lines it says it shows, the room it had, and its pixels. */
async function shown(page: Page): Promise<Shown> {
    const got = await page.locator('#stave-view-canvas').evaluate((c: HTMLCanvasElement) => {
        const paper = c.parentElement as HTMLElement, style = getComputedStyle(paper);
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let s = '';
        for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
        return {
            perLine: Number(c.dataset.perLine), lines: Number(c.dataset.lines), w: c.width, h: c.height, cssW: parseFloat(c.style.width),
            room: paper.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), rgba: btoa(s),
        };
    });
    return { ...got, data: Buffer.from(got.rgba, 'base64') };
}
const lum = (s: Shown, x: number, y: number): number => {
    const i = (Math.round(y) * s.w + Math.round(x)) * 4;
    return 0.2126 * s.data[i] + 0.7152 * s.data[i + 1] + 0.0722 * s.data[i + 2];
};
const rgb = (s: Shown, x: number, y: number): number[] => { const i = (Math.round(y) * s.w + Math.round(x)) * 4; return [s.data[i], s.data[i + 1], s.data[i + 2]]; };
const hexOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * The canvas against the stave it should show: the lines the room allows; every note's head where the scene puts it, in
 * its bell's colour, or in ink with none of that colour; no bar line between two boxes or at a line's end; and the
 * stave's five lines drawn as far as the board goes and no further.
 */
function expectTheStave(s: Shown, read: Read, what: string): void {
    const lines = freeLinesOf(read.tune.key, read.beats, s.room);
    expect([s.perLine, s.lines], `${what}: the lines the room allows`).toEqual([lines.layout.perLine, lines.layout.lines]);
    expect(Math.abs(s.cssW - lines.frame.width * lines.scale), `${what}: as wide as its lines at their scale`).toBeLessThan(1);
    const k = s.w / lines.frame.width;
    const at = (x: number, y: number) => [(x - lines.frame.x) * k, (y - lines.frame.y) * k] as const;
    const scene = sceneUpTo(staveScene(read.tune, 0, {}, lines.layout), read.beats);
    // A head for every note where it is struck, and one more for each end of a line a note is held over, where it is written again and tied.
    for (const n of read.notes) expect(scene.heads.some((h) => h.at === n.at && h.step === n.step), `${what}: a head for the note on beat ${n.at + 1}`).toBe(true);
    const over = read.notes.reduce((sum, n) => sum + Math.floor((n.at + n.beats - 1) / lines.layout.perLine) - Math.floor(n.at / lines.layout.perLine), 0);
    expect(scene.heads.length, `${what}: ${over} written again over a line's end`).toBe(read.notes.length + over);
    expect(scene.ties.length > 0, `${what}: tied where a note is held over a line's end, and only there`).toBe(over > 0);
    const S = STAVE_PAGE.space;
    // Each tie is drawn: ink at the crescent's middle, between its outer curve and its inner one.
    for (const tie of scene.ties) {
        const [x, y] = at((tie.from + tie.to) / 2, tie.y + (tie.below ? 1 : -1) * tie.depth * 0.44);
        const darkest = Math.min(...[-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => lum(s, x + dx, y + dy))));
        expect(darkest, `${what}: the tie from beat ${tie.joins[0] + 1} to beat ${tie.joins[1] + 1}`).toBeLessThan(140);
    }
    for (const head of scene.heads) {
        // A head is about 1.7 spaces wide and 1.1 high: its pixels are looked for in a box round its middle.
        const [cx, cy] = at(head.x, head.y);
        const want = head.colour ? hexOf(head.colour) : null;
        // The colour its bell has, whether or not this stave shows it: a head in ink has none of it.
        const bell = hexOf(bellColourOf(head.step, read.tune.key));
        let found = 0, belled = 0;
        for (let y = Math.round(cy - 0.5 * S * k); y <= cy + 0.5 * S * k; y++) for (let x = Math.round(cx - 0.8 * S * k); x <= cx + 0.8 * S * k; x++) {
            const c = rgb(s, x, y);
            if (want ? c.every((v, j) => Math.abs(v - want[j]) <= 40) : lum(s, x, y) < 90) found++;
            if (c.every((v, j) => Math.abs(v - bell[j]) <= 30)) belled++;
        }
        expect(found, `${what}: the note on beat ${head.at + 1} is drawn, ${want ? `in its bell's colour ${head.colour}` : 'in ink'}`).toBeGreaterThan(12 * k);
        if (!want) expect(belled, `${what}: the note on beat ${head.at + 1} has none of its bell's colour`).toBe(0);
        else expect(belled, `${what}: the note on beat ${head.at + 1} is its bell's colour`).toBeGreaterThan(6 * k);
    }
    // Between every two boxes of a line, half-way: only the stave's five lines are dark from its top line to its bottom
    // one. A bar line would be dark all the way down.
    for (const st of scene.staves) {
        const boxes = scene.boxes.filter((b) => Math.floor(b.index / lines.layout.perLine) === st.line);
        for (let i = 0; i + 1 < boxes.length; i++) {
            const gapX = boxLeft(lines.layout, i) + lines.layout.boxWidth + (STAVE_PAGE.gap * S) / 2;
            const [x, y0] = at(gapX, st.top), [, y1] = at(gapX, st.top + 4 * S);
            let dark = 0;
            for (let y = Math.ceil(y0) + 2; y < Math.floor(y1) - 2; y++) if (lum(s, x, y) < 140) dark++;
            expect(dark, `${what}: no bar line after box ${boxes[i].index + 1}`).toBeLessThan(0.4 * (y1 - y0));
        }
        // The five lines, in the first gap: dark at each line's height, light half-way between two.
        const gx = boxLeft(lines.layout, 0) + lines.layout.boxWidth + (STAVE_PAGE.gap * S) / 2;
        for (let line = 0; line < 5; line++) {
            const [x, y] = at(gx, stepY(st.top, 8 - 2 * line));
            const darkest = Math.min(...[-1, 0, 1].map((d) => lum(s, x, y + d)));
            expect(darkest, `${what}: stave line ${line + 1} of line ${st.line + 1}`).toBeLessThan(140);
        }
        const [mx, my] = at(gx, stepY(st.top, 7));
        expect(lum(s, mx, my), `${what}: paper between two lines`).toBeGreaterThan(200);
        // Where the line ends (after the board's last note, on its last line): the five lines reach it, no bar line
        // closes it, and past it there is paper.
        const [ex, ey0] = at(st.right, st.top), [, ey1] = at(st.right, st.top + 4 * S);
        for (let line = 0; line < 5; line++) {
            const [x, y] = at(st.right - 0.3 * S, stepY(st.top, 8 - 2 * line));
            expect(Math.min(...[-1, 0, 1].map((d) => lum(s, x, y + d))), `${what}: stave line ${line + 1} reaches the end of line ${st.line + 1}`).toBeLessThan(140);
            const [px, py] = at(st.right + 0.5 * S, stepY(st.top, 8 - 2 * line));
            if (px < s.w - 1) expect(Math.min(...[-1, 0, 1].map((d) => lum(s, px, py + d))), `${what}: stave line ${line + 1} stops at the end of line ${st.line + 1}`).toBeGreaterThan(200);
        }
        let marked = 0;
        for (let y = Math.ceil(ey0) + 2; y < Math.floor(ey1) - 2; y++) if (Math.min(...[-1, 0, 1].map((d) => lum(s, ex + d, y))) < 200) marked++;
        expect(marked, `${what}: no bar line closes line ${st.line + 1}`).toBeLessThan(0.4 * (ey1 - ey0));
    }
    // The line the board ends on stops there, where a line with more beats than the board has left would run on.
    const last = scene.staves[scene.staves.length - 1];
    if (read.beats % lines.layout.perLine) expect(last.right, `${what}: the last line stops after the board's last beat`).toBeLessThan(lines.layout.lineEnd);
    expect(staveTop(0)).toBe(scene.staves[0].top);
}

test.describe('See it on the stave: a board of cards as the stave writes it @stave-view', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('a board of bells: the button stands beside Key in the Audio panel; the view shows the board\'s notes in their bells\' colours on a stave with no time signature and no bar lines, reads them out, and changes nothing', async ({ page }) => {
        test.setTimeout(120_000);
        await makeTheBoard(page);
        await openAudio(page);
        await expect(open(page)).toBeVisible();
        await expect(open(page)).toHaveText('See it on the stave');
        // A way to a view, and said to be one: not a question that opens and shuts.
        await expect(open(page)).toHaveAttribute('aria-haspopup', 'dialog');
        expect([await open(page).getAttribute('aria-expanded'), await open(page).getAttribute('aria-controls')]).toEqual([null, null]);
        await expect(why(page)).toBeHidden();
        // Beside Key: in its row, after it, and a target of 44 px or more.
        const [key, button] = [(await page.locator('#audio-key').boundingBox())!, (await open(page).boundingBox())!];
        expect(Math.abs(key.y + key.height / 2 - (button.y + button.height / 2)), 'level with Key').toBeLessThan(8);
        expect(button.x, 'after Key').toBeGreaterThan(key.x + key.width);
        expect(Math.min(button.width, button.height), 'a target of 44 px').toBeGreaterThanOrEqual(44);
        // The panel is no taller for it: every audio control is still in view without scrolling.
        for (const id of ['audio-sound', 'audio-key', 'stave-view-open', 'audio-tempo', 'audio-countin', 'audio-beat']) await expect(page.locator(`#${id}`), `#${id} in view`).toBeInViewport({ ratio: 1 });

        const before = { timings: await hook(page, 'getTimings'), style: await hook(page, 'getStyle'), undo: await page.locator('#btn-global-undo').isEnabled(), sources: JSON.stringify((await hook(page, 'getSources')).origin) };
        await open(page).click();
        await expect(view(page)).toBeVisible();
        await expect(page.locator('#stave-view-title'), 'the view\'s heading has the focus').toBeFocused();
        const read = reading(60, { keyed: true, colours: true });
        await expect(summary(page)).toHaveText(`The notes of your board on the stave: 7 notes, 12 beats, with do on C: the Key in Audio.${TAIL}`);
        expect(boardSummary(read)).toBe(await summary(page).textContent());
        await expect(notes(page)).toHaveText([
            'C, Do: a crotchet, 1 beat', 'D, Re: a crotchet, 1 beat', 'E, Mi: a crotchet, 1 beat', 'G, Sol: a minim, 2 beats', 'A, La: a minim, 2 beats',
            'C, High do: a semibreve, 4 beats', 'C, Do: a crotchet, 1 beat',
        ]);
        expect(read.notes.map(noteWords)).toEqual(await notes(page).allTextContents());
        await expect(page.locator('#stave-view-canvas')).toHaveAttribute('role', 'img');
        const s = await shown(page);
        expect([s.perLine, s.lines], 'twelve beats on one line of sixteen at this width').toEqual([16, 1]);
        expectTheStave(s, read, 'bells in C');
        // Do is red in both octaves, and re another colour: the heads are the bells'.
        expect(bellColourOf(read.notes[0].step, read.tune.key)).toBe(bellColourOf(read.notes[5].step, read.tune.key));

        // Back to the video: the focus returns to the button that opened the view.
        await page.locator('#stave-view-back').click();
        await expect(view(page)).toBeHidden();
        await expect(open(page)).toBeFocused();
        // By the keyboard: Enter opens it, Escape closes it.
        await page.keyboard.press('Enter');
        await expect(view(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(view(page)).toBeHidden();
        await expect(open(page)).toBeFocused();
        // The browser's Back closes the view and stays on the video's page.
        await open(page).click();
        await expect(view(page)).toBeVisible();
        await page.goBack();
        await expect(view(page)).toBeHidden();
        await expect(page.locator('#result-view')).toBeVisible();

        // Only looked at: no cue, no style, no music and no edit to undo that was not there before.
        const after = { timings: await hook(page, 'getTimings'), style: await hook(page, 'getStyle'), undo: await page.locator('#btn-global-undo').isEnabled(), sources: JSON.stringify((await hook(page, 'getSources')).origin) };
        expect(after).toEqual(before);
    });

    test('the Key chosen for the video is the key the stave is in: B flat, D and F each with do where it sounds, and the view says which', async ({ page }) => {
        test.setTimeout(150_000);
        await makeTheBoard(page);
        const DO: Readonly<Record<number, readonly [said: string, first: string, last: string]>> = {
            58: ['B flat', 'B flat, Do: a crotchet, 1 beat', 'B flat, High do: a semibreve, 4 beats'],
            62: ['D', 'D, Do: a crotchet, 1 beat', 'D, High do: a semibreve, 4 beats'],
            65: ['F', 'F, Do: a crotchet, 1 beat', 'F, High do: a semibreve, 4 beats'],
        };
        const seen: Shown[] = [];
        for (const tonic of [58, 62, 65]) {
            await setAudio(page, { key: tonic });
            await expect(open(page)).toHaveText('See it on the stave');
            await open(page).click();
            await expect(view(page)).toBeVisible();
            const [said, first, last] = DO[tonic];
            await expect(summary(page)).toHaveText(`The notes of your board on the stave: 7 notes, 12 beats, with do on ${said}: the Key in Audio.${TAIL}`);
            await expect(notes(page).first()).toHaveText(first);
            await expect(notes(page).nth(5)).toHaveText(last);
            // In F the third note of the scale is A, and the fourth B flat: mi is written A, with no accidental of its own.
            if (tonic === 65) await expect(notes(page).nth(2)).toHaveText('A, Mi: a crotchet, 1 beat');
            const s = await shown(page);
            expectTheStave(s, reading(tonic, { keyed: true, colours: true }), `bells with do on ${said}`);
            seen.push(s);
            await page.keyboard.press('Escape');
            await expect(view(page)).toBeHidden();
        }
        // Three different staves: a key is not drawn as another.
        expect(new Set(seen.map((s) => s.data.toString('base64'))).size, 'three different pictures').toBe(3);
    });

    test('a key the stave does not write: the button asks "Why not on the stave?", and pressing it writes the reason under the row and takes it away again; no view opens, and nothing is drawn in a nearer key', async ({ page }) => {
        test.setTimeout(120_000);
        await makeTheBoard(page);
        const REASONS: Readonly<Record<number, string>> = {
            59: 'Do is on B, a key of five sharps. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.',
            61: 'Do is on D flat, a key of five flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.',
            63: 'Do is on E flat, a key of three flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.',
            64: 'Do is on E, a key of four sharps. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.',
        };
        for (const tonic of [63, 59, 61, 64]) {
            await setAudio(page, { key: tonic });
            await expect(open(page)).toBeVisible();
            await expect(open(page)).toHaveText('Why not on the stave?');
            await expect(open(page)).toBeEnabled();
            await expect(open(page)).toHaveAttribute('aria-expanded', 'false');
            await expect(open(page)).toHaveAttribute('aria-controls', 'stave-view-why');
            expect(await open(page).getAttribute('aria-haspopup'), 'a question, not a way to a view').toBeNull();
            await expect(why(page), 'no reason until it is asked for').toBeHidden();
            await open(page).click();
            await expect(why(page)).toBeVisible();
            await expect(why(page)).toHaveText(REASONS[tonic]);
            await expect(why(page)).toHaveAttribute('role', 'status');
            await expect(open(page)).toHaveAttribute('aria-expanded', 'true');
            await expect(page.locator('#stave-view'), 'no view').toBeHidden();
            if (tonic === 63) {
                // Pressed again, the reason is taken away.
                await open(page).click();
                await expect(why(page)).toBeHidden();
                await expect(open(page)).toHaveAttribute('aria-expanded', 'false');
                await open(page).click();
                await expect(why(page)).toHaveText(REASONS[63]);
            }
        }
        // A key the stave writes: the way to the view again, and the reason for the other key is gone.
        await setAudio(page, { key: 62 });
        await expect(open(page)).toHaveText('See it on the stave');
        expect([await open(page).getAttribute('aria-expanded'), await open(page).getAttribute('aria-controls')]).toEqual([null, null]);
        await expect(open(page)).toHaveAttribute('aria-haspopup', 'dialog');
        await expect(why(page)).toBeHidden();
        await expect(why(page)).toHaveText('');
        await open(page).click();
        await expect(view(page)).toBeVisible();
        await expect(summary(page)).toContainText('with do on D: the Key in Audio.');
    });

    test('hand signs: the same notes with do named, their heads in ink; written note cards: each where its card writes it, with no do, no key signature and no Key to choose', async ({ page }) => {
        test.setTimeout(150_000);
        await makeTheBoard(page, HAND_SIGNS);
        await openAudio(page);
        await expect(page.locator('#audio-key'), 'hand signs are heard in a key').toBeVisible();
        await open(page).click();
        await expect(view(page)).toBeVisible();
        await expect(summary(page)).toHaveText(`The notes of your board on the stave: 7 notes, 12 beats, with do on C: the Key in Audio.${TAIL}`);
        await expect(notes(page).nth(3)).toHaveText('G, Sol: a minim, 2 beats');
        const hands = reading(60, { keyed: true, colours: false });
        expect(hands.tune.colours).toBe(false);
        expectTheStave(await shown(page), hands, 'hand signs in C');
        await page.keyboard.press('Escape');

        await startCards(page, WRITTEN_NOTES);
        for (const [name, beats] of [['C', 1], ['E', 2], ['G', 1], ['High C', 4]] as const) await place(page, name, beats);
        await makeCardsVideo(page);
        await openAudio(page);
        await expect(page.locator('#audio-key'), 'a written pitch has no do to move').toBeHidden();
        await expect(open(page)).toBeVisible();
        await expect(open(page)).toHaveText('See it on the stave');
        await open(page).click();
        await expect(view(page)).toBeVisible();
        await expect(summary(page)).toHaveText(`The notes of your board on the stave: 4 notes, 8 beats, each where its card writes it.${TAIL}`);
        await expect(notes(page)).toHaveText(['C: a crotchet, 1 beat', 'E: a minim, 2 beats', 'G: a crotchet, 1 beat', 'C: a semibreve, 4 beats']);
        const written = boardOnStave({ tonic: 60, events: [[1, 0, 1], [3, 0, 2], [5, 0, 1], [1, 1, 4]].map(([degree, octave, beats], i) => ({ id: `c${i}`, degree, octave, beats })) }, { keyed: false });
        if (written.ok === false) throw new Error(written.why);
        const s = await shown(page);
        expect([s.perLine, s.lines], 'eight beats on one line of eight').toEqual([8, 1]);
        expectTheStave(s, written, 'written note cards');
    });

    test('the lines follow the room: on a phone the same board is drawn in lines of eight, and the stave is drawn again when the window changes', async ({ page }) => {
        test.setTimeout(120_000);
        await makeTheBoard(page);
        await openAudio(page);
        await open(page).click();
        await expect(view(page)).toBeVisible();
        const read = reading(60, { keyed: true, colours: true });
        const wide = await shown(page);
        expect([wide.perLine, wide.lines]).toEqual([16, 1]);
        await page.setViewportSize({ width: 390, height: 800 });
        await expect.poll(async () => (await shown(page)).perLine, 'drawn again for the narrower room').toBe(8);
        const narrow = await shown(page);
        expect(narrow.lines).toBe(2);
        expect(BOARD_BEATS).toBe(12);
        expectTheStave(narrow, read, 'on a phone');
        // The whole stave is inside the view, with no sideways scroll.
        const overflow = await page.locator('#stave-view').evaluate((d) => d.scrollWidth - d.clientWidth);
        expect(overflow, 'no sideways scroll in the view').toBeLessThanOrEqual(1);
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect.poll(async () => (await shown(page)).perLine).toBe(16);
    });

    test('offered only where it says something: not for a board of rhythm cards, not for a tune already written on the stave, not where a board of other cards is opened, and not on See Song\'s own page', async ({ page }) => {
        test.setTimeout(200_000);
        // Rhythm's cards have no pitch.
        await startCards(page, '/resource-creator-rhythm/');
        await page.locator('#resource-tray').getByRole('button').first().click();
        await makeCardsVideo(page);
        await openAudio(page);
        await expect(open(page)).toBeHidden();
        await expect(why(page)).toBeHidden();
        // Notation's Create writes on the stave already.
        await startStave(page);
        await writeTheFixture(page);
        await makeStaveVideo(page);
        await expect(open(page)).toBeHidden();
        // A board of bells opened where hand signs are made: the Audio panel says where it was made, and its music is
        // shown there, in the look of its own cards. Opened on its own page again, the view is offered.
        await makeTheBoard(page);
        const saved = JSON.stringify(await saveAnyway(page));
        await page.goto(HAND_SIGNS);
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await loadAndWait(page, saved, { name: 'bells.json' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toContainText('Open it there to change its audio.');
        await expect(open(page), 'not this page\'s board').toBeHidden();
        await expect(why(page)).toBeHidden();
        await page.goto(BELLS);
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await loadAndWait(page, saved, { name: 'bells.json' });
        await openAudio(page);
        await expect(open(page), 'its own page').toBeVisible();
        await expect(open(page)).toHaveText('See it on the stave');
        // See Song's own page has no board of cards.
        await page.goto('/resource-creator/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await expect(open(page)).toBeHidden();
        await expect(page.locator('#stave-view')).toBeHidden();
        expect(BELLS).toBe('/resource-creator-pitch/');
    });
});
