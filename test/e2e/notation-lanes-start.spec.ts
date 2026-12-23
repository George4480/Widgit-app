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
const WHY_E_FLAT = 'The lanes show the board on the stave. Do is on E flat, a key of three flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.';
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

test.describe('The three lanes are where a video starts @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('a tune written on the stave and a board of bells open in the lanes with nothing pressed: drawn in them, nothing to undo, the two lanes the first of their styles', async ({ page }) => {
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
});

// Found on the way (KD113). The lanes' line stands under the Key because the foot of the Audio panel, where the line that
// says how the making went is, is out of sight at this size: the panel is shorter than what it holds.
test.describe('The Audio panel of a board made from cards @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test.fail('at 1280 x 720 the Audio panel says how the making went in sight, with nothing scrolled', {
        tag: ['@known-defect', '@KD113', '@C17'],
        annotation: {
            type: 'known-defect',
            description: 'The Audio panel on a made board\'s video (resource-creator/index.html, #audio-settings-details; src/workspace/make-board.ts, wireAudio) shows about 345 px of itself at 1280 x 720 and holds about 495 px, so it scrolls. Its status line (#audio-status: "Making the audio again...", "The audio is ready.", or that the audio could not be made) is the last thing in it: some 90 px below what is in sight when the Key or the Tempo has just been changed. It is a status, so a screen reader is told; a person looking is not, until the panel is scrolled.',
        },
    }, async ({ page }) => {
        await makeTheBoard(page);
        // From C to D: both are keys the stave writes, so only the status line has anything to say.
        await setAudio(page, { key: 62 });
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        const seen = await audioStatus(page).evaluate((el) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + 4, (r.top + r.bottom) / 2);
            return !!hit && (hit === el || el.contains(hit));
        });
        expect(seen, '"The audio is ready." in sight where the key was chosen').toBe(true);
    });
});

