// The three lanes are where a video starts (the owner, 23 December 2026). They are the one view in which a tune's rhythm
// cards, its stave and its bells play together, so a video made from Notation's Create, or from a board of bells in
// Pitch's Create, opens in them with nothing pressed, and they are the first two of its styles. Until then a tune
// opened as its sheet and a board on the conveyor, and the lanes were three presses away with nothing to say they were
// there.
//
// What does not start in them, and why:
//   - a board the lanes are not for (hand signs, written note cards, rhythm cards): it opens on the conveyor, as it did;
//   - a board of bells in a key the stave does not write: the lanes show the board on the stave, so they cannot. It
//     opens on the conveyor, is owed the lanes, and goes into them when its key is one the stave writes.
// What is never changed: a style the person chose, and a video opened from a file.
//
// The lanes themselves (what each frame holds) are notation-lanes.spec.ts's; the rule's own cases are unit tests
// (test/unit/board-lanes.test.ts, compile-pitch-board.test.ts, compile-stave.test.ts).

import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { holdDecodes, openAudio, setAudio } from './support/audio';
import { BELLS, HAND_SIGNS, WRITTEN_NOTES, beatMiddle, makeCardsVideo, makeTheBoard, place, startCards, trayCard } from './support/bells';
import { revealSettings } from './support/settings';
import { chooseLanes, chooseSheet, makeVideo, presentation, startMaking, styleButton, styles, writeTheFixture } from './support/stave';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { setMode } from './characterisation/c10-11-helpers';
import { expect, test } from './support/test';

/** The styles as the page has them, and with the two lanes first, as a board they can show has them. */
const PAGE_ORDER = ['Conveyor', 'Follow the sheet', 'Spotlight', 'Phrase line', 'Now / Next', 'Vertical', 'Lanes', 'Lanes grid'];
const LANES_FIRST = ['Lanes', 'Lanes grid', 'Conveyor', 'Follow the sheet', 'Spotlight', 'Phrase line', 'Now / Next', 'Vertical'];
const WHY_E_FLAT = 'The lanes show the board on the stave. The key is E flat, which has three flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.';
const E_FLAT = 63, F = 65;

/** Each style in the order the page holds it: its name, whether it is offered, and whether it is shown at all. */
const styleList = (page: Page) => styles(page).evaluateAll((bs) => bs.map((b) => [b.querySelector('.tile-label')?.textContent, !(b as HTMLButtonElement).disabled, !(b as HTMLButtonElement).hidden]));
const names = async (page: Page) => (await styleList(page)).map(([name]) => name);
const boardMusic = async (page: Page) => ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
/** What the frame at a beat's middle is of: "lanes 2" for beat 2 drawn in the lanes. */
const frameAt = async (page: Page, beat: number) => (await hook(page, 'frameFingerprints', [beatMiddle(beat)]))[0].notes;
/** The Audio panel's two lines: how the making went, and what the last change did to the lanes. */
const audioStatus = (page: Page) => page.locator('#audio-status');
const lanesLine = (page: Page) => page.locator('#audio-lanes');
const undo = (page: Page) => page.locator('#btn-global-undo');
const audioPanel = (page: Page) => page.locator('#audio-settings-details');
const tempoOf = async (page: Page) => (await boardMusic(page)).definition.tempo;

/**
 * Hold the quarter of a second a change to the audio waits before its video is made, from now until `stop`: `end` ends
 * the wait of the last change at once. So a test can say exactly when a change's wait ends, against a video being made
 * or a view left. It is the only wait of 250 ms the app has (src/workspace/make-board.ts, wireAudio); every other
 * timer runs as it does.
 */
async function holdQuarterSeconds(page: Page): Promise<{ end(): Promise<void>; stop(): Promise<void> }> {
    await page.evaluate(() => {
        const w = window as any;
        w.__setTimeout ??= window.setTimeout;
        w.__clearTimeout ??= window.clearTimeout;
        w.__waits = [];
        (window as any).setTimeout = (fn: () => void, ms?: number, ...rest: unknown[]) => {
            if (ms !== 250) return w.__setTimeout.call(window, fn, ms, ...rest);
            w.__waits.push(fn);
            return -w.__waits.length;   // below zero: no timer of the browser's has it
        };
        (window as any).clearTimeout = (id?: number) => {
            if (typeof id === 'number' && id < 0) w.__waits[-id - 1] = null; else w.__clearTimeout.call(window, id);
        };
    });
    return {
        end: () => page.evaluate(() => {
            const w = window as any;
            const fn = w.__waits.at(-1);
            if (!fn) throw new Error('No change to the audio is waiting.');
            w.__waits[w.__waits.length - 1] = null;
            fn();
        }),
        stop: () => page.evaluate(() => {
            const w = window as any;
            window.setTimeout = w.__setTimeout;
            window.clearTimeout = w.__clearTimeout;
        }),
    };
}

test.describe('The three lanes are where a video starts @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('a tune written on the stave and a board of bells open in the lanes with nothing pressed: drawn in them, nothing to undo, the two lanes the first of their styles @smoke', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        expect(await presentation(page), 'the tune').toBe('lanes');
        expect(await frameAt(page, 2), 'drawn in the lanes before anything is pressed').toBe('lanes 2');
        await expect(undo(page), 'opened in them, not changed to them').toBeDisabled();
        await revealSettings(page);
        expect(await styleList(page), 'the lanes first, then the sheet; the rest are not for a tune on the stave')
            .toEqual(LANES_FIRST.map((name) => [name, name.startsWith('Lanes') || name === 'Follow the sheet', true]));
        await expect(styleButton(page, 'lanes')).toHaveClass(/\bactive\b/);

        await makeTheBoard(page);
        expect(await presentation(page), 'the board of bells').toBe('lanes');
        expect(await frameAt(page, 2)).toBe('lanes 2');
        await expect(undo(page)).toBeDisabled();
        await revealSettings(page);
        expect(await styleList(page), 'the lanes first, and every style offered').toEqual(LANES_FIRST.map((name) => [name, true, true]));
        await expect(styleButton(page, 'lanes')).toHaveClass(/\bactive\b/);
        expect((await saveAnyway(page)).styleConfig, 'and it is saved as it is shown').toMatchObject({ presentationMode: 'lanes', sheetMode: true });
    });

    test('a board the lanes are not for opens on the conveyor, as it did: hand signs, written note cards and rhythm cards; its styles are in the page\'s own order, the lanes not shown', async ({ page }) => {
        test.setTimeout(200_000);
        const asItWas = async (what: string) => {
            expect(await presentation(page), what).toBe('conveyor');
            expect((await hook(page, 'frameFingerprints', [beatMiddle(1)]))[0].notes ?? '', `${what}: not drawn in the lanes`).not.toMatch(/^lanes/);
            await expect(undo(page), what).toBeDisabled();
            await revealSettings(page);
            expect(await styleList(page), what).toEqual(PAGE_ORDER.map((name) => [name, true, !name.startsWith('Lanes')]));
            await expect(page.locator('#lanes-not-now'), what).toBeHidden();
        };
        await makeTheBoard(page, HAND_SIGNS);
        await asItWas('hand signs');
        await startCards(page, WRITTEN_NOTES);
        for (const [name, beats] of [['C', 1], ['E', 2], ['G', 1]] as const) await place(page, name, beats);
        await makeCardsVideo(page);
        await asItWas('written note cards');
        await startCards(page, '/resource-creator-rhythm/');
        for (const name of ['Beet', 'Cherry', 'Beet']) await trayCard(page, name).click();
        await makeCardsVideo(page);
        await asItWas('rhythm cards');
    });

    test('at 1280 x 720 the two lanes are the first two styles a board of bells is shown, top left and in sight as the styles open; pressed where it stands, a lanes button keeps the focus', async ({ page }) => {
        test.setTimeout(150_000);
        await makeTheBoard(page);
        // The settings as a person opens them: the panel, and the presentation group alone.
        await page.evaluate(() => {
            const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement;
            panel.open = true;
            panel.removeAttribute('data-picking');
            (document.querySelector('.seg-group[data-style="displayMode"]')!.closest('details.drawer') as HTMLDetailsElement).open = true;
        });
        const placed = await styles(page).evaluateAll((bs) => bs.map((b) => {
            const r = b.getBoundingClientRect();
            const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
            const hit = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight ? document.elementFromPoint(x, y) : null;
            return { name: b.querySelector('.tile-label')?.textContent, seen: !!hit && (hit === b || b.contains(hit)), top: Math.round(r.top), left: Math.round(r.left) };
        }));
        const [lanes, grid, ...rest] = placed;
        expect([lanes.name, grid.name]).toEqual(['Lanes', 'Lanes grid']);
        expect([lanes.seen, grid.seen], 'in sight with nothing scrolled').toEqual([true, true]);
        expect(grid.top, 'side by side').toBe(lanes.top);
        expect(grid.left).toBeGreaterThan(lanes.left);
        for (const other of rest) {
            expect(other.top, `${other.name} is not above the lanes`).toBeGreaterThanOrEqual(lanes.top);
            if (other.top === lanes.top) expect(other.left, `${other.name} is after the lanes in their row`).toBeGreaterThan(grid.left);
        }
        // Undo brings the controls in step with the style put back. The lanes are already first, so they are not moved,
        // and the button the person is on keeps the focus (a button moved in the page loses it): Lanes grid picked by
        // the keyboard, then undone by the keyboard.
        const gridButton = styleButton(page, 'lanesGrid');
        await gridButton.focus();
        await page.keyboard.press('Enter');
        await expect.poll(() => presentation(page)).toBe('lanesGrid');
        await page.keyboard.press('Control+z');
        await expect.poll(() => presentation(page)).toBe('lanes');
        await expect(styleButton(page, 'lanes'), 'the controls are in step').toHaveClass(/\bactive\b/);
        await expect(gridButton, 'still focused').toBeFocused();
        expect(await names(page)).toEqual(LANES_FIRST);
    });

    test('a board of bells in a key the stave does not write: its lanes are greyed and back where the page has them, after the six; in a key it writes they are first again', async ({ page }) => {
        test.setTimeout(150_000);
        await makeTheBoard(page);
        await setAudio(page, { key: E_FLAT });
        await revealSettings(page);
        expect(await styleList(page), 'E flat: shown, not offered, last').toEqual(PAGE_ORDER.map((name) => [name, !name.startsWith('Lanes'), true]));
        await expect(page.locator('#lanes-not-now')).toHaveText(WHY_E_FLAT);
        await setAudio(page, { key: F });
        await revealSettings(page);
        expect(await styleList(page), 'F: first, and offered').toEqual(LANES_FIRST.map((name) => [name, true, true]));
        await expect(page.locator('#lanes-not-now')).toBeHidden();
    });

    test('a tempo changed while the key\'s change is still being made does not lose what was said of the lanes: the Audio panel still says it once both are made, and puts it away at the next change', async ({ page }) => {
        test.setTimeout(200_000);
        await makeTheBoard(page);
        await openAudio(page);
        /** Change the key, hold the video part of the way through opening, change the tempo meanwhile, then let both be made. */
        const keyThenTempo = async (key: number, tempo: number) => {
            const songs = await holdDecodes(page);
            await page.locator('#audio-key').selectOption(String(key));
            await songs.held(1);
            await expect(audioStatus(page)).toHaveText('Making the audio again...');
            await page.locator('#audio-tempo').fill(String(tempo));
            // The change waits a quarter of a second for another, then finds the first still being made and is made after it.
            await page.waitForTimeout(500);
            await songs.stop();
            await expect.poll(async () => (await boardMusic(page)).definition.tempo, { timeout: 30_000 }).toBe(tempo);
            await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
            expect((await boardMusic(page)).definition.tonic).toBe(key);
        };
        // Out of the lanes: the sentence and its reason are there once the tempo, too, is made.
        await keyThenTempo(E_FLAT, 100);
        await expect(lanesLine(page)).toHaveText(`The video is on the conveyor now. ${WHY_E_FLAT}`);
        expect(await presentation(page)).toBe('conveyor');
        // A change of its own, later, does nothing to the lanes: the line is put away, not said again.
        await setAudio(page, { tempo: 90 });
        await expect(lanesLine(page)).toBeHidden();
        // Into the lanes: the same, the other way.
        await keyThenTempo(F, 110);
        await expect(lanesLine(page)).toHaveText('The video is in lanes now.');
        expect(await presentation(page)).toBe('lanes');
        await setAudio(page, { tempo: 90 });
        await expect(lanesLine(page)).toBeHidden();
        // Shut, the panel forgets the last change: a style may be picked before it is opened again.
        await setAudio(page, { key: E_FLAT });
        await expect(lanesLine(page)).toBeVisible();
        await page.locator('#btn-toggle-audio').click();
        await expect(page.locator('#audio-settings-details')).not.toHaveAttribute('open', '');
        await page.locator('#btn-toggle-audio').click();
        await expect(page.locator('#audio-settings-details')).toHaveAttribute('open', '');
        await expect(lanesLine(page)).toBeHidden();
        await expect(lanesLine(page)).toHaveJSProperty('hidden', true);
        await expect(lanesLine(page)).toHaveText('');
        // The video is still owed the lanes, said or not: a key the stave writes brings them.
        await setAudio(page, { key: F });
        await expect(lanesLine(page)).toHaveText('The video is in lanes now.');
        expect(await presentation(page)).toBe('lanes');
        // In them again, it is owed nothing: the conveyor picked straight afterwards is the person's, and is kept.
        await revealSettings(page);
        await setMode(page, 'conveyor');
        await setAudio(page, { tempo: 100 });
        await expect(lanesLine(page)).toBeHidden();
        expect(await presentation(page), 'the conveyor picked after the lanes came back').toBe('conveyor');
    });

    test('a video opened from a file is as it was saved: on the conveyor in a key the stave does not write, it stays on the conveyor when its key is one the stave writes, and the lanes are one pick away', async ({ page }) => {
        test.setTimeout(200_000);
        await makeTheBoard(page);
        await setAudio(page, { key: E_FLAT });
        expect(await presentation(page), 'put on the conveyor by its key, and owed the lanes').toBe('conveyor');
        await expect(lanesLine(page)).toBeVisible();
        const saved = await saveAnyway(page);
        expect(saved.styleConfig.presentationMode).toBe('conveyor');
        // Opened over the video it was saved from, which was owed the lanes: the file's video is owed nothing.
        const said = await loadAndWait(page, JSON.stringify(saved), { name: 'bells-in-e-flat.json' });
        expect(said.join('\n')).not.toMatch(/[Ll]anes/);
        expect((await hook(page, 'getView')).view).toBe('result-view');
        expect(await presentation(page)).toBe('conveyor');
        await expect(lanesLine(page), 'the line about the video before is put away').toBeHidden();
        await setAudio(page, { key: F });
        await expect(lanesLine(page), 'nothing is said of the lanes: nothing was done to them').toBeHidden();
        expect(await presentation(page), 'as it was saved').toBe('conveyor');
        // The lanes are offered now, the first of its styles.
        await revealSettings(page);
        expect(await styleList(page)).toEqual(LANES_FIRST.map((name) => [name, true, true]));
        await chooseLanes(page, 'lanes');
        expect(await frameAt(page, 2)).toBe('lanes 2');
    });

    test('a style picked is kept when the audio is changed, for a tune and for a board of bells; made afresh from the stave or the board, the video starts in the lanes again', async ({ page }) => {
        test.setTimeout(200_000);
        // A tune as its sheet: a new tempo makes it again as its sheet.
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseSheet(page);
        await setAudio(page, { tempo: 100 });
        await expect(lanesLine(page), 'a tune has nothing to be said of the lanes').toBeHidden();
        expect(await presentation(page), 'the tune made again').toBe('sheet');

        // A board of bells in Spotlight: a new tempo and a new key make it again in Spotlight.
        await makeTheBoard(page, BELLS);
        await revealSettings(page);
        await setMode(page, 'spotlight');
        await setAudio(page, { tempo: 100, key: F });
        await expect(lanesLine(page)).toBeHidden();
        expect(await presentation(page), 'the board made again').toBe('spotlight');
        // Back at the board and made afresh, a video is a new one: it starts where every new video does. (A style
        // picked is not remembered from one video to the next; nor was it before the lanes were the start.)
        const afresh = async () => {
            await page.locator('#back-to-sync-from-result').click();
            await expect(page.locator('#define-symbols-view')).toBeVisible();
            await makeCardsVideo(page);
        };
        await afresh();
        expect(await presentation(page), 'made afresh').toBe('lanes');
        // A new video has had no change to its audio: what the Audio panel said of the one before is put away. Made
        // afresh in E flat it is on the conveyor for want of the lanes, and is owed them like any board first made there.
        await setAudio(page, { key: E_FLAT });
        await expect(lanesLine(page)).toBeVisible();
        await afresh();
        expect((await boardMusic(page)).definition.tonic, 'in the key last chosen').toBe(E_FLAT);
        expect(await presentation(page)).toBe('conveyor');
        await openAudio(page);
        await expect(lanesLine(page), 'nothing was taken from the new video').toBeHidden();
        await expect(lanesLine(page)).toHaveText('');
        await setAudio(page, { key: F });
        await expect(lanesLine(page)).toHaveText('The video is in lanes now.');
        expect(await presentation(page)).toBe('lanes');
    });

    // The five tests from here to the end of this group are for what a review found before this was merged (23 December 2026).

    test('Lanes grid taken away by a key comes back as Lanes grid, not as Lanes; a change made meanwhile does not lose which', async ({ page }) => {
        test.setTimeout(200_000);
        await makeTheBoard(page);
        await chooseLanes(page, 'lanesGrid');
        await setAudio(page, { key: E_FLAT });
        await expect(lanesLine(page)).toHaveText(`The video is on the conveyor now. ${WHY_E_FLAT}`);
        expect(await presentation(page)).toBe('conveyor');
        await setAudio(page, { tempo: 100 });
        expect(await presentation(page), 'still on the conveyor at the new tempo').toBe('conveyor');
        await setAudio(page, { key: F });
        await expect(lanesLine(page)).toHaveText('The video is in lanes now.');
        expect(await presentation(page), 'the lanes it was in').toBe('lanesGrid');
        await revealSettings(page);
        await expect(styleButton(page, 'lanesGrid'), 'the controls are in step').toHaveClass(/\bactive\b/);
        expect((await saveAnyway(page)).styleConfig, 'and it is saved as it is shown').toMatchObject({ presentationMode: 'lanesGrid', sheetMode: true });
    });

    test('a round set up on the conveyor a key put the video on is kept when the key allows the lanes again: the video stays on the conveyor with its round, and is owed the lanes no longer', async ({ page }) => {
        test.setTimeout(200_000);
        const round = page.locator('#style-round-enabled');
        const roundOn = async () => (await hook(page, 'getStyle')).roundEnabled;
        await makeTheBoard(page);
        await setAudio(page, { key: E_FLAT });
        expect(await presentation(page), 'put on the conveyor by its key, and owed the lanes').toBe('conveyor');
        // The conveyor is where a round is set up, and the lanes draw none.
        await revealSettings(page);
        await round.check();
        expect(await roundOn()).toBe(true);
        await setAudio(page, { key: F });
        expect(await presentation(page), 'kept on the conveyor: in the lanes the round would be gone from the video').toBe('conveyor');
        expect(await roundOn(), 'with its round').toBe(true);
        expect((await hook(page, 'frameFingerprints', [beatMiddle(2)]))[0].notes ?? '', 'not drawn in the lanes').not.toMatch(/^lanes/);
        await expect(lanesLine(page), 'nothing is said of the lanes: nothing was done to them').toBeHidden();
        // The lanes can show the board in F: they are offered, first of its styles, one pick away.
        await revealSettings(page);
        expect(await styleList(page)).toEqual(LANES_FIRST.map((name) => [name, true, true]));
        // The conveyor is the person's now. With the round switched off again, a later change does not move the video.
        await round.uncheck();
        expect(await roundOn()).toBe(false);
        await setAudio(page, { tempo: 100 });
        expect(await presentation(page), 'owed nothing more').toBe('conveyor');
        await expect(lanesLine(page)).toBeHidden();
    });

    test('what a change did to the lanes while the Audio panel was shut is said when it is opened, where it is still so; a style picked meanwhile puts it away', async ({ page }) => {
        test.setTimeout(250_000);
        const toggle = page.locator('#btn-toggle-audio');
        /** Change the key, and shut the panel while the video is still being made: what the change did is written with the panel shut. */
        const madeWhileShut = async (key: number) => {
            await openAudio(page);
            const songs = await holdDecodes(page);
            await page.locator('#audio-key').selectOption(String(key));
            await songs.held(1);
            await toggle.click();
            await expect(audioPanel(page)).not.toHaveAttribute('open', '');
            await songs.stop();
            await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
        };
        const open = async () => {
            await toggle.click();
            await expect(audioPanel(page)).toHaveAttribute('open', '');
        };
        const putAway = async (what: string) => {
            await expect(lanesLine(page), what).toBeHidden();
            await expect(lanesLine(page), what).toHaveText('');
        };
        await makeTheBoard(page);
        // Out of the lanes with the panel shut, and nothing picked: it is on the conveyor still, and the panel says so.
        await madeWhileShut(E_FLAT);
        await open();
        await expect(lanesLine(page)).toHaveText(`The video is on the conveyor now. ${WHY_E_FLAT}`);
        // Into them with the panel shut, and nothing picked: said.
        await madeWhileShut(F);
        await open();
        await expect(lanesLine(page)).toHaveText('The video is in lanes now.');
        // Into them with the panel shut, then the conveyor picked before it is opened: the video is not in lanes, and it is not said.
        await setAudio(page, { key: E_FLAT });
        await madeWhileShut(F);
        expect(await presentation(page)).toBe('lanes');
        await revealSettings(page);
        await setMode(page, 'conveyor');
        await open();
        await putAway('in lanes no longer');
        // Out of them with the panel shut, then Spotlight picked: the video is not on the conveyor, and it is not said.
        await chooseLanes(page, 'lanes');
        await madeWhileShut(E_FLAT);
        expect(await presentation(page)).toBe('conveyor');
        await revealSettings(page);
        await setMode(page, 'spotlight');
        await open();
        await putAway('on the conveyor no longer');
    });

    test('a change made while a video is being made does not take away what was said of the lanes, though its quarter second ends after that video is made', async ({ page }) => {
        test.setTimeout(200_000);
        await makeTheBoard(page);
        await openAudio(page);
        const waits = await holdQuarterSeconds(page);
        const songs = await holdDecodes(page);
        // The key's change is being made; the tempo is changed meanwhile, and waits.
        await page.locator('#audio-key').selectOption(String(E_FLAT));
        await waits.end();
        await songs.held(1);
        await expect(audioStatus(page)).toHaveText('Making the audio again...');
        await page.locator('#audio-tempo').fill('100');
        // The key's video is made before the tempo's wait ends: the line is said, and the tempo is still to come.
        await songs.stop();
        await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(lanesLine(page)).toHaveText(`The video is on the conveyor now. ${WHY_E_FLAT}`);
        expect(await tempoOf(page), 'the tempo is not made yet').toBe(80);
        // The tempo is moved again before its wait has ended (it is still being dragged): the wait begins again, and
        // is still that of a change begun while the key's video was being made.
        await page.locator('#audio-tempo').fill('110');
        // Its wait ends now, after that video was made. The line stays: it would be gone a moment after it was shown.
        await waits.end();
        await expect.poll(() => tempoOf(page), { timeout: 30_000 }).toBe(110);
        await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(lanesLine(page), 'still said').toHaveText(`The video is on the conveyor now. ${WHY_E_FLAT}`);
        // A change of its own, made with no video being made, puts the line away as it always did.
        await page.locator('#audio-tempo').fill('90');
        await waits.end();
        await expect.poll(() => tempoOf(page), { timeout: 30_000 }).toBe(90);
        await expect(lanesLine(page)).toBeHidden();
        await waits.stop();
    });

    test('a change to the audio and then Back, before the change is made: no video is made over the board, nothing waits for one, and the next video made has the change', async ({ page }) => {
        test.setTimeout(200_000);
        await makeTheBoard(page);
        await revealSettings(page);
        await setMode(page, 'spotlight');
        await openAudio(page);
        const waits = await holdQuarterSeconds(page);
        const songs = await holdDecodes(page);
        await page.locator('#audio-tempo').fill('100');
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        // The change's wait ends with the board on show. A video made now would open over it, in the styles a first video has.
        await waits.end();
        await page.waitForTimeout(1000);
        expect(await page.evaluate(() => (window as any).__held.length), 'no video was begun').toBe(0);
        expect((await hook(page, 'getView')).view, 'still at the board').toBe('define-symbols-view');
        expect(await tempoOf(page), 'the video left behind is as it was').toBe(80);
        await songs.stop();
        await waits.stop();
        // Saving waits for audio that is being made again: with none being made, it does not wait.
        expect((await saveAnyway(page)).styleConfig.presentationMode, 'saved at once, the video as it was left').toBe('spotlight');
        // The change is kept: the next video made from the board has it, and the panel says so.
        await makeCardsVideo(page);
        expect(await tempoOf(page), 'the tempo chosen before Back').toBe(100);
        expect(await presentation(page), 'a video made afresh').toBe('lanes');
        await openAudio(page);
        await expect(page.locator('#audio-tempo')).toHaveValue('100');
    });
});

// KD113, mended. The line that says how the making went ("Making the audio again...", "The audio is ready.", or that it
// could not be made) was the last thing in the Audio panel. At 1280 x 720 the panel showed 345 px of the 494 it held,
// so the line was out of sight where the key or the tempo had just been changed, until the panel was scrolled. It
// stands beside the panel's name now, in a row that stays in sight while the panel scrolls.
test.describe('The Audio panel of a board made from cards @lanes', () => {
    // The tempo's number ("80 beats a minute") stands beside the word Tempo, and the slider is under the two. The number
    // was under the slider, on a third line. The field is 34 px shorter for it, which is room the rest of the panel uses.
    for (const [width, height] of [[1280, 720], [390, 800], [320, 640]] as const) {
        test(`at ${width} x ${height} the tempo's number stands beside its name, over the slider`, { tag: ['@C17'] }, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await makeTheBoard(page);
            await openAudio(page);
            const field = () => page.locator('#audio-tempo').evaluate((slider) => {
                const field = slider.closest('label')!, r = (e: Element | Range) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
                const of = (e: Element) => { const range = document.createRange(); range.selectNodeContents(e); return r(range); };
                return { field: r(field), word: of(field.querySelector('span')!), number: of(field.querySelector('output')!), slider: r(slider), says: field.querySelector('output')!.textContent, order: [...field.children].map((e) => e.tagName.toLowerCase()), described: slider.getAttribute('aria-describedby') === field.querySelector('output')!.id };
            });
            const m = await field();
            expect(m.says).toBe('80 beats a minute');
            expect(Math.round(m.number.left - m.word.right), 'the number starts a field\'s gap after the word').toBe(8);
            expect(Math.abs((m.number.top + m.number.bottom) / 2 - (m.word.top + m.word.bottom) / 2), 'and is level with it').toBeLessThanOrEqual(1.5);
            expect(m.number.right, 'inside the field').toBeLessThanOrEqual(m.field.right + 0.5);
            expect(m.slider.top, 'the slider is under the two').toBeGreaterThanOrEqual(Math.max(m.word.bottom, m.number.bottom) - 4);
            expect([Math.round(m.slider.left - m.field.left), Math.round(m.field.right - m.slider.right)], 'and as wide as the field, less its own margin').toEqual([2, 2]);
            expect(Math.round(m.field.bottom - m.field.top), 'the field: a line of words, and the slider').toBe(48);
            // The page itself is as it was written: the word, the slider, then the number, which describes the slider.
            expect([m.order, m.described]).toEqual([['span', 'input', 'output'], true]);
            // Moved, the slider's number changes where it stands. (At 320 px a number of three figures is 6 px too wide
            // to stand beside the word: it goes under it, from the field's own start, with the slider under that.)
            await setAudio(page, { tempo: 132 });
            const moved = await field();
            expect(moved.says).toBe('132 beats a minute');
            if (width > 320) expect(Math.round(moved.number.left - moved.word.right), 'still beside the word').toBe(8);
            else expect([Math.round(moved.number.left - moved.field.left), moved.number.top >= moved.word.bottom - 4], 'under the word, from the field\'s start').toEqual([0, true]);
            expect([moved.slider.top >= moved.number.bottom - 4, moved.number.right <= moved.field.right + 0.5], 'the slider under it, and the number inside the field').toEqual([true, true]);
        });
    }

    test.use({ viewport: { width: 1280, height: 720 } });

    const look = (page: Page) => audioPanel(page).evaluate((panel) => {
        const box = (e: Element) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
        const status = document.getElementById('audio-status')!, head = panel.querySelector('.audio-panel-head')!, title = panel.querySelector('.audio-title')!, s = box(status), h = box(head);
        const under = (x: number, y: number) => { const hit = document.elementFromPoint(x, y); return !!hit && head.contains(hit); };
        // The line's own words (its box may be as tall as the row), against the panel's name.
        const range = document.createRange();
        range.selectNodeContents(status);
        const words = range.getBoundingClientRect(), name = box(title);
        return {
            scrolls: panel.scrollHeight - panel.clientHeight, sideways: panel.scrollWidth - panel.clientWidth, panel: box(panel), head: h, status: s, key: box(document.getElementById('audio-key')!), sound: box(document.getElementById('audio-sound')!),
            // The line itself can be pointed at (nothing is over it), and it is inside the window.
            seen: (() => { const hit = document.elementFromPoint(s.left + 4, (s.top + s.bottom) / 2); return !!hit && (hit === status || status.contains(hit)) && s.top >= 0 && s.bottom <= innerHeight; })(),
            // Beside the panel's name and level with it; or, a line too long for that, under the name from the row's own start.
            besideTheName: words.left >= name.right + 11.5 && Math.abs((words.top + words.bottom) / 2 - (name.top + name.bottom) / 2) <= 1.5,
            underTheName: words.top >= name.bottom + 1.5 && Math.abs(words.left - name.left) <= 6 && words.right <= h.right - 20,
            // The row is the topmost thing all along its own box: what scrolls under it does not show through.
            rowOnTop: under(h.left + 6, h.top + 3) && under(h.right - 6, h.top + 3) && under(h.left + 6, h.bottom - 3) && under(h.right - 6, h.bottom - 3) && under((h.left + h.right) / 2, (h.top + h.bottom) / 2),
            ground: [getComputedStyle(head).backgroundColor, getComputedStyle(panel).backgroundColor], foot: [getComputedStyle(head).borderBottomWidth, getComputedStyle(head).borderBottomColor, getComputedStyle(panel).borderTopColor],
            corners: [getComputedStyle(head).borderTopLeftRadius, getComputedStyle(head).borderTopRightRadius, getComputedStyle(panel).borderTopLeftRadius], sticks: getComputedStyle(head).position,
        };
    });

    for (const [width, height] of [[1280, 720], [1366, 650], [1280, 600], [1024, 768]] as const) {
        test(`at ${width} x ${height} the Audio panel says how the making went in sight: with nothing scrolled, with the panel scrolled to its end, and as the keyboard goes back up it`, { tag: ['@KD113', '@C17'] }, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await makeTheBoard(page);
            // From C to D: both are keys the stave writes, so only the status line has anything to say.
            await setAudio(page, { key: 62 });
            await expect(audioStatus(page)).toHaveText('The audio is ready.');
            const first = await look(page);
            expect(first.scrolls, 'the panel holds more than it shows here, so it scrolls').toBeGreaterThan(40);
            expect(first.sideways, 'and never sideways').toBeLessThanOrEqual(0);
            expect([first.seen, first.besideTheName], '"The audio is ready." in sight where the key was chosen, beside the panel\'s name').toEqual([true, true]);
            // The row reaches the panel's own edges (inside its 1 px edge), so nothing shows round it, and has the
            // panel's ground, its top corners and a line along its foot.
            expect([first.head.left - first.panel.left, first.head.top - first.panel.top, first.panel.right - first.head.right].map(Math.round), 'the row against the panel\'s edges').toEqual([1, 1, 1]);
            expect(first.ground[0], 'the row\'s ground is the panel\'s').toBe(first.ground[1]);
            expect(first.foot, 'a line along the row\'s foot, the colour of the panel\'s edge').toEqual(['1px', first.foot[2], first.foot[2]]);
            expect(first.corners.slice(0, 2), 'the row\'s top corners are the panel\'s').toEqual([first.corners[2], first.corners[2]]);

            // Scrolled to its end, the row has not moved and the line is still in sight, over what scrolls under it.
            await audioPanel(page).evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
            const end = await look(page);
            expect(await audioPanel(page).evaluate((panel) => panel.scrollTop), 'the panel is scrolled').toBeGreaterThan(40);
            expect([end.seen, end.rowOnTop, Math.round(end.head.top - first.head.top), Math.round(end.status.top - first.status.top)], 'scrolled to its end: the line in sight, the row on top and where it was').toEqual([true, true, 0, 0]);
            expect(end.sound.top, 'the Sound has scrolled up, under the row').toBeLessThan(end.head.bottom);
            // And at every place the panel can be scrolled to, nothing that scrolls shows through the row or over it.
            const through = await audioPanel(page).evaluate((panel) => {
                const head = panel.querySelector('.audio-panel-head')!, over: string[] = [];
                let places = 0;
                for (let y = 0; y <= panel.scrollHeight - panel.clientHeight; y += 3, places++) {
                    panel.scrollTop = y;
                    const h = head.getBoundingClientRect();
                    for (let x = 0.02; x < 1; x += 0.06) for (let down = 0.06; down < 1; down += 0.22) {
                        const hit = document.elementFromPoint(h.left + h.width * x, h.top + h.height * down);
                        if (!hit || !head.contains(hit)) over.push(`scrolled ${y}: ${hit ? hit.tagName.toLowerCase() + '#' + hit.id : 'nothing'}`);
                    }
                }
                return { places, over: [...new Set(over)] };
            });
            expect(through.places, 'the places the panel was scrolled to').toBeGreaterThan(12);
            expect(through.over, 'what shows over the row, at any of them').toEqual([]);

            // Going back up the panel by the keyboard, each setting reached is brought clear of the row, not left under it.
            await page.locator('#audio-beat').focus();
            const reached: string[] = [];
            for (let i = 0; i < 5; i++) {
                await page.keyboard.press('Shift+Tab');
                const at = await page.evaluate(() => { const a = document.activeElement!, r = a.getBoundingClientRect(), head = document.querySelector('.audio-panel-head')!.getBoundingClientRect(), panel = document.getElementById('audio-settings-details')!.getBoundingClientRect(); return { id: a.id, clear: r.top >= head.bottom - 0.5 && r.bottom <= panel.bottom + 0.5 }; });
                expect(at.clear, `${at.id}, reached going back up: clear of the row`).toBe(true);
                reached.push(at.id);
            }
            expect(reached, 'the panel\'s settings, last to first').toEqual(['audio-countin', 'audio-tempo', 'stave-view-open', 'audio-key', 'audio-sound']);

            // The longest thing the line says (src/workspace/make-board.ts) is too long to stand beside the name: it goes
            // under the name, the whole width of the row, and nothing runs out of the panel. The row is taller then, and
            // a setting reached going back up is still clear of it.
            await audioStatus(page).evaluate((el) => { el.textContent = 'The audio is ready. How long 12 of the cards are held could not be read, so they will not sound. Take them off and place them again.'; });
            await audioPanel(page).evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
            const long = await look(page);
            expect([long.underTheName, long.seen, long.rowOnTop, long.sideways <= 0], 'the longest line: under the name, in sight, the row on top, nothing sideways').toEqual([true, true, true, true]);
            expect(long.head.bottom - long.head.top, 'the row at its tallest is no taller than what the keyboard is kept clear by').toBeLessThanOrEqual(116);
            await page.locator('#audio-beat').focus();
            for (let i = 0; i < 5; i++) {
                await page.keyboard.press('Shift+Tab');
                const at = await page.evaluate(() => { const a = document.activeElement!, r = a.getBoundingClientRect(), head = document.querySelector('.audio-panel-head')!.getBoundingClientRect(); return { id: a.id, clear: r.top >= head.bottom - 0.5 }; });
                expect(at.clear, `${at.id}, reached going back up under the taller row: clear of it`).toBe(true);
            }
        });
    }

    for (const [width, height] of [[768, 1024], [390, 800]] as const) {
        test(`at ${width} x ${height}, where it is the page that scrolls, the line is just above the Sound and the Key, and its row goes with the panel`, { tag: ['@KD113', '@C17'] }, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await makeTheBoard(page);
            await setAudio(page, { key: 62 });
            await page.locator('#audio-key').evaluate((el) => el.scrollIntoView({ block: 'center' }));
            const m = await look(page);
            expect(m.scrolls, 'the panel does not scroll inside itself here').toBeLessThanOrEqual(0);
            expect(m.sticks, 'so its first row is a row like any other').toBe('static');
            expect([m.seen, m.besideTheName], 'with the Key in the middle of the screen, the line is in sight beside the panel\'s name').toEqual([true, true]);
            expect(Math.round(m.key.top - m.status.bottom), 'the line is this far above the Key (it was more than 300 px under it)').toBe(79);
        });
    }

    // KD115, mended. "Play the steady beat with the sounds" is a box to tick and its words. Where the words fitted
    // beside the box (1280 x 720, 768 x 1024) the row was 26 px tall, a target under the 44 px this app keeps to; and
    // where they did not (1024 x 768, a phone) the words stood under the box. The words stand beside the box at every
    // size, on as many lines as they take, and the row is 44 px tall or more, all of it a press on the box.
    for (const [width, height, lines] of [[1280, 720, 1], [1024, 768, 2], [768, 1024, 1], [390, 800, 2], [320, 640, 2]] as const) {
        test(`at ${width} x ${height} the steady beat's box has its words beside it, on ${lines === 1 ? 'one line' : 'two lines'}, and the two are one target 44 px tall or more`, { tag: ['@KD115', '@C17'] }, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await makeTheBoard(page);
            await openAudio(page);
            const box = page.locator('#audio-beat'), row = page.locator('label[for="audio-beat"]');
            const m = await box.evaluate((el) => {
                const label = el.closest('label')!, words = label.querySelector('span')!;
                const r = (e: Element | Range) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, height: b.height }; };
                const range = document.createRange();
                range.selectNodeContents(words);
                // Every setting of the panel that is pressed, and how tall it is. (A slider is not one of them: its
                // track is thin, and its thumb is See Song's own, the same on every slider of the app.)
                const targets = [...label.closest('.audio-panel')!.querySelectorAll<HTMLElement>('select, button, label:has(> input[type=checkbox])')].map((e) => `${e.id || e.getAttribute('for')}: ${Math.round(e.getBoundingClientRect().height) >= 44 ? 'tall enough' : Math.round(e.getBoundingClientRect().height) + ' px'}`);
                // The other fields are a word and then its setting, 8 px after it: they are not what this is about, and
                // are as they were.
                const after = ['audio-sound', 'audio-key', 'audio-countin'].map((id) => {
                    const set = document.getElementById(id)!, word = document.createRange();
                    word.selectNodeContents(set.closest('label')!.querySelector('span')!);      // the word itself, not the box it is in
                    return Math.round(set.getBoundingClientRect().left - word.getBoundingClientRect().right);
                });
                return { row: r(label), box: r(el), words: r(range), lines: new Set([...range.getClientRects()].map((c) => Math.round(c.top))).size, targets, after };
            });
            expect(m.row.height, 'the row is a target this tall').toBeGreaterThanOrEqual(44);
            expect(m.words.left - m.box.right, 'the words start beside the box: a field\'s gap of 8 px after the box\'s own margin of 3').toBeCloseTo(11, 0);
            expect(Math.abs((m.box.top + m.box.bottom) / 2 - (m.words.top + m.words.bottom) / 2), 'the box is level with the middle of its words').toBeLessThanOrEqual(1.5);
            expect(m.lines, 'the lines the words take').toBe(lines);
            expect([m.words.right <= m.row.right + 0.5, m.words.top >= m.row.top - 0.5, m.words.bottom <= m.row.bottom + 0.5], 'the words are inside the row').toEqual([true, true, true]);
            expect(m.targets, 'every setting of the panel that is pressed').toEqual(['audio-sound: tall enough', 'audio-key: tall enough', 'stave-view-open: tall enough', 'audio-countin: tall enough', 'audio-beat: tall enough']);
            // (At 320 px the Sound's list is wider than what is left beside its word, and stands under it, as it did.)
            if (width > 320) expect(m.after, 'the Sound, the Key and the Count-in: each 8 px after its word, as they were').toEqual([8, 8, 8]);
            // A press in the row's own corner, well clear of the box, ticks the box: the whole row is the target.
            await row.scrollIntoViewIfNeeded();
            await expect(box).toBeChecked();
            await row.click({ position: { x: (m.row.right - m.row.left) - 4, y: 4 } });
            await expect(box, 'a press in the corner of the row unticks the box').not.toBeChecked();
            await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
        });
    }
});

// Found by the same review (KD114). A video made again is built from the board, the style and the marks as they were
// when its making began, and takes the project's place when it is made, about a second later. What is done in between
// is undone. A change that has not begun to be made is safe (the test above): this is the making itself.
test.describe('What is done while the audio is being made again @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });
    const known = {
        tag: ['@known-defect', '@KD114', '@C10'],
        annotation: {
            type: 'known-defect',
            description: 'A video made again (src/workspace/make-board.ts, build) is compiled from the board, the settings and the marks read as its making begins, and replaces the open project when it lands (index.tsx: setDoor commits a video made again whatever view is on show, and the loader shows the view the project names). So Back pressed meanwhile is answered by the video opening again, a card placed on the board meanwhile is gone, and a style picked meanwhile is put back.',
        },
    };
    /** Change the tempo and hold the video part of the way through being made again. */
    const beginMaking = async (page: Page) => {
        await makeTheBoard(page);
        await openAudio(page);
        const songs = await holdDecodes(page);
        await page.locator('#audio-tempo').fill('100');
        await songs.held(1);
        await expect(audioStatus(page)).toHaveText('Making the audio again...');
        return songs;
    };

    test.fail('Back to the board while a video is being made again: the board stays on show, with a card placed on it since', known, async ({ page }) => {
        test.setTimeout(150_000);
        const tiles = async () => (await hook(page, 'getPages'))[0].tiles.length;
        const songs = await beginMaking(page);
        const cards = await tiles();
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await place(page, 'Re', 1);
        expect(await tiles()).toBe(cards + 1);
        await songs.stop();
        await expect(audioStatus(page)).not.toHaveText('Making the audio again...', { timeout: 30_000 });
        expect((await hook(page, 'getView')).view, 'still at the board').toBe('define-symbols-view');
        expect(await tiles(), 'with the card placed since').toBe(cards + 1);
    });

    test.fail('a style picked while a video is being made again is the video\'s style once it is made', known, async ({ page }) => {
        test.setTimeout(150_000);
        const songs = await beginMaking(page);
        await revealSettings(page);
        await setMode(page, 'spotlight');
        await songs.stop();
        await expect(audioStatus(page)).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect(await tempoOf(page), 'the tempo is made').toBe(100);
        expect(await presentation(page), 'in the style picked meanwhile').toBe('spotlight');
    });
});
