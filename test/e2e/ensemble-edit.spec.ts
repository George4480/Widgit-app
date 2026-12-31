// A part of a piece opened on the page it was made on, changed there, and its piece brought up to date when Update is
// pressed (src/ensemble/page.ts opens it and takes it back; src/workspace/open-part.ts is the Create page's side;
// src/teach/part-open.ts what goes between them; src/teach/arrangement-edit.ts, updatePart, what it does to the piece).
//
// The owner, 28 December 2026: a teacher is to be able to open a part where it was made, change it there and put it back
// in its piece on purpose. Nothing is written over by itself, and no other piece changes with it.
//
// What is proved here is done in a real browser on a built copy of the app, in one tab, as a teacher goes there and back.
// Nothing here is heard by a person, and no tablet or phone is used.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { boardCells } from '../../src/geometry/grid-slots';
import { SENT_KEY, writeSent } from '../../src/teach/board-sent';
import { OPEN_KEY } from '../../src/teach/part-open';
import { makePng } from './characterisation/upload-define-helpers';
import { confirmDialog, hook, openFile, saveProject } from './support/app';
import { setAudio } from './support/audio';
import { cardBoard, staveBoard, tuneOfSteps, type SavedBoard } from './support/boards';
import { pitchKey } from './support/stave';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { expect, test } from './support/test';

const ENSEMBLE = '/ensemble/';
const KEPT = 'seesong.ensemble.piece';

// A page that does not go where a test waits for it to go, or a tab that does not open, fails that test within half a
// minute, and says which wait it was. Left to the test's own limit it would take two minutes to say less.
test.beforeEach(({ context }) => { context.setDefaultTimeout(30_000); });

interface KeptPart {
    id: string; name: string; tonic?: number; entry: unknown; sound: { voice: string }; shown: unknown;
    music: { kind: string; definition: { events: unknown[]; tempo: number; tonic?: number } };
    from: { set: string; title: string; digest: string; on?: string; file?: string } | null;
}
interface KeptPiece { title: string; tempo: number; time: number | null; parts: KeptPart[] }

/** The piece the Ensemble page keeps on the device, as it is written there; null where it keeps none. */
const kept = (page: Page): Promise<KeptPiece | null> => page.evaluate((key) => { const text = localStorage.getItem(key); return text === null ? null : JSON.parse(text).piece; }, KEPT);
const partOf = async (page: Page, name: string): Promise<KeptPart> => (await kept(page))!.parts.find((p) => p.name === name)!;
/** What waits in the tab for the other page: which part, and whether it is on its way back. Null where nothing does. */
const slot = (page: Page): Promise<{ name: string; back: string | null } | null> => page.evaluate((key) => { const text = sessionStorage.getItem(key); return text === null ? null : JSON.parse(text); }, OPEN_KEY);

const told = (page: Page) => page.locator('.ens-told:visible');
const heads = (page: Page) => page.locator('.ens-head');
const headOf = (page: Page, name: string) => heads(page).getByRole('button', { name: new RegExp(`^${name}: `) });
const inspector = (page: Page) => page.locator('.ens-inspector');
const editButton = (page: Page) => inspector(page).locator('[data-key^="edit:"]');
const undoButton = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
const atEnsemble = (page: Page) => page.waitForFunction(() => location.pathname === '/ensemble/' && !!(window as any).__seesongTest?.ensemble);

/**
 * Press Example for the piece these tests are run on. Where the page's hook can put that piece under the tile (it can
 * once the tile opens a song for a teacher), it is asked to first.
 */
async function pressExample(page: Page): Promise<void> {
    await page.evaluate(() => (window as any).__seesongTest.ensemble.fixture?.());
    await page.getByRole('button', { name: /^Example/ }).click();
}

/**
 * The Ensemble page, with its example piece or with these boards brought into a new one. A page that comes with the
 * example on it already (it is kept on the device from the last time) is left as it comes.
 */
async function ensemble(page: Page, boards?: readonly SavedBoard[]): Promise<void> {
    await page.goto(ENSEMBLE);
    await atEnsemble(page);
    if (!boards) {
        if ((await heads(page).count()) === 0) await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        return;
    }
    await page.locator('#ens input[type=file][multiple]').setInputFiles(boards.map((b) => ({ name: b.name, mimeType: 'application/json', buffer: Buffer.from(b.text) })));
    await expect(heads(page)).toHaveCount(boards.length);
}

const updateButton = (page: Page) => page.getByRole('button', { name: /^Update "/ });
/** Wait for a Create page with a part laid on it: the page is the part's, and Update is there once its board is. */
async function opened(page: Page): Promise<void> {
    await page.waitForFunction(() => location.pathname.startsWith('/resource-creator-') && !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(updateButton(page)).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/\bhas-part\b/);
}
/** Open the settings of the part of this name, where they are not open already: a second press would put them away. */
async function choose(page: Page, name: string): Promise<void> {
    if ((await headOf(page, name).getAttribute('aria-expanded')) !== 'true') await headOf(page, name).click();
    await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText(name);
}
/** Press Edit on the part of this name, and wait for its page. */
async function edit(page: Page, name: string): Promise<void> {
    await choose(page, name);
    await editButton(page).click();
    await opened(page);
}
async function update(page: Page): Promise<void> {
    await updateButton(page).click();
    await atEnsemble(page);
}
const card = (page: Page, name: string) => page.locator('#resource-tray').getByRole('button', { name: `Place ${name} (` });
const tiles = async (page: Page): Promise<number> => (await hook(page, 'getPages')).reduce((n: number, p: { tiles: unknown[] }) => n + p.tiles.length, 0);
const wayBack = (page: Page) => page.locator('#place-back');
const nameInBar = (page: Page) => page.locator('#make-title');
/** Why a press came to nothing, where each kind of page shows it. */
const notice = (page: Page) => page.locator('#make-notice');
const staveNotice = (page: Page) => page.locator('#stave-refused');
/** What waits in the tab, said to be on its way back, as Update leaves it: for what can have happened to the piece since. */
const sendBack = (page: Page) => page.evaluate((key) => {
    const open = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...open, back: new Date().toISOString() }));
}, OPEN_KEY);
async function takeOut(page: Page, name: string): Promise<void> {
    await choose(page, name);
    await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await expect(headOf(page, name)).toHaveCount(0);
}

/** What the example piece says once its bells have a third card, of one beat: they come in on bar 2 and now end in bar 3. */
const LONGER = 'The piece goes on to the end of bar 3: "Bells" ends 3 beats before.';

test.describe('a part goes to the page it was made on, and comes back when Update is pressed @ensemble-edit', () => {
    test('a part of bells: the page is the part\'s, with its board laid and one yellow button; what is changed there is in the piece only once Update is pressed, in its place, as one step that Undo takes back @smoke', async ({ page }) => {
        await ensemble(page);
        const before = (await kept(page))!;
        await headOf(page, 'Bells').click();
        await expect(editButton(page)).toHaveAccessibleName('Edit "Bells" in Pitch');
        await editButton(page).click();
        await opened(page);

        // The page: the address says that a part is open and nothing of it; its name, the way back, and nothing to undo.
        const { pathname, hash, search } = new URL(page.url());
        expect({ pathname, hash, search }).toEqual({ pathname: '/resource-creator-pitch/', hash: '#part', search: '' });
        await expect(page).toHaveTitle('Bells — Pitch: Create — See Song');
        await expect(nameInBar(page)).toHaveText('Bells');
        await expect(nameInBar(page)).toBeInViewport({ ratio: 1 });
        await expect(wayBack(page)).toHaveAccessibleName('Back to Ensemble');
        await expect(wayBack(page)).toHaveAttribute('href', ENSEMBLE);
        await expect(wayBack(page).locator('img')).toHaveAttribute('src', /ensemble/);
        await expect(page.locator('#place-across'), 'the section\'s activities are no step from here').toBeHidden();
        await expect(page.locator('#make-kinds'), 'nor is another kind of card').toBeHidden();
        expect(await tiles(page)).toBe(2);
        await expect(page.locator('#btn-global-undo')).toBeDisabled();
        // Update is the yellow one, and Video is not.
        const yellow = async () => page.locator('.make-pages-go').getByRole('button').evaluateAll((all) => all.map((b) => `${b.textContent!.trim()}${getComputedStyle(b).backgroundColor === getComputedStyle(document.querySelector('#btn-make-ensemble')!).backgroundColor ? '*' : ''}`));
        expect(await yellow()).toEqual(['Video', 'Update*']);
        await expect(updateButton(page)).toHaveAccessibleName('Update "Bells" in Ensemble');
        await expect(page.locator('#resource-live')).toContainText('"Bells", from your piece. Press Update to put it back.');

        // Changed here, the piece is as it was: nothing goes by itself.
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        expect(await kept(page)).toEqual(before);

        await update(page);
        // It is told under the bar that Undo is in, with what the change did to the piece: the bells now end in a third bar.
        // The part's lane has the focus, and no settings lie over the lanes. The part is as its board is, and all the piece
        // says of it stays.
        await expect(told(page)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER}`);
        await expect(told(page)).not.toHaveClass(/\brefused\b/);
        await expect(told(page)).toBeInViewport({ ratio: 1 });
        await expect(undoButton(page)).toBeInViewport({ ratio: 1 });
        await expect(headOf(page, 'Bells')).toBeFocused();
        await expect(inspector(page)).toBeHidden();
        const after = (await kept(page))!, was = before.parts[2], is = after.parts[2];
        expect(after.parts.map((p) => p.name)).toEqual(before.parts.map((p) => p.name));
        expect([was.music.definition.events.length, is.music.definition.events.length]).toEqual([2, 3]);
        expect({ ...is, music: null, from: null }).toEqual({ ...was, music: null, from: null });
        expect(is.from!.digest, 'another board than it was made from').not.toBe(was.from!.digest);
        expect({ ...after, parts: after.parts.filter((p) => p.id !== is.id) }, 'and nothing else of the piece').toEqual({ ...before, parts: before.parts.filter((p) => p.id !== is.id) });

        // It was one step, and it is not done again when the page is loaded again.
        await undoButton(page).click();
        expect((await kept(page))!.parts).toEqual(before.parts);
        await page.reload();
        await atEnsemble(page);
        expect((await kept(page))!.parts).toEqual(before.parts);
        await expect(told(page)).toHaveCount(0);
    });

    // Each kind of board there is, by the part of a piece it makes: where Edit goes, what is laid there, and a change.
    const HANDS = cardBoard('Hands.json', 'handsigns', [['hand-do', 1], ['hand-mi', 1], ['hand-do-high', 2]]);
    const NOTES = cardBoard('Notes.json', 'pitches', [['pitch-c4', 1], ['pitch-e4', 1], ['pitch-g4', 2]]);
    const CLAPS = cardBoard('Claps.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { instrument: 'drum', tempo: 72 });
    const FRUIT = cardBoard('Fruit.json', 'rhythm', [['beet'], ['cherry'], ['shh']]);
    for (const { board, set, section, press } of [
        { board: HANDS, set: 'handsigns', section: 'Pitch', press: 'Sol' },
        { board: NOTES, set: 'pitches', section: 'Pitch', press: 'A' },
        { board: CLAPS, set: 'syllables', section: 'Rhythm', press: 'Ta di' },
        { board: FRUIT, set: 'rhythm', section: 'Rhythm', press: 'Beet' },
    ] as const) {
        const name = board.name.replace('.json', '');
        test(`a board of ${set} opens on its own page with its cards, comes back the same where nothing is changed, and with one more card where one is added`, async ({ page }) => {
            await ensemble(page, [board]);
            const before = await partOf(page, name);
            await headOf(page, name).click();
            await expect(editButton(page)).toHaveAccessibleName(`Edit "${name}" in ${section}`);
            await editButton(page).click();
            await opened(page);
            expect(new URL(page.url()).pathname).toBe(`/resource-creator-${set}/`);
            expect(await tiles(page)).toBe(before.music.definition.events.length);

            // Nothing changed: nothing is done, and that is said.
            await update(page);
            await expect(told(page)).toHaveText(`Nothing in "${name}" was changed.`);
            expect(await partOf(page, name)).toEqual(before);
            await expect(undoButton(page), 'the page has been loaded again, and this is no step').toBeDisabled();

            await edit(page, name);
            await card(page, press).click();
            await expect.poll(() => tiles(page)).toBe(before.music.definition.events.length + 1);
            await update(page);
            await expect(told(page)).toHaveText(`"${name}" is as you changed it in ${section}.`);
            const after = await partOf(page, name);
            const own = after.music.definition, its = before.music.definition;
            expect(own.events).toHaveLength(its.events.length + 1);
            expect((own.events as { onset?: unknown }[]).slice(0, its.events.length).map((e) => ({ ...e, id: null }))).toEqual((its.events as object[]).map((e) => ({ ...e, id: null })));
            // Its sound and its tempo are what they were: neither was chosen again there.
            expect({ ...own, events: null, title: null, id: null }).toEqual({ ...its, events: null, title: null, id: null });
            expect(after.sound).toEqual(before.sound);
        });
    }

    test('a tune is on the stave as it was written, with its key, its time and what is shown of its notes, nothing to undo, and its name in the bar over it', async ({ page }) => {
        const tune = staveBoard('Recorders.json', { ...tuneOfSteps([[2, 1], [3, 2], [1, 1], [null, 1], [2, 2]], { tonic: 55 }), colours: true, names: false }, { tempo: 96 });
        await ensemble(page, [tune]);
        const before = await partOf(page, 'Recorders');
        await edit(page, 'Recorders');
        expect(new URL(page.url()).pathname).toBe('/resource-creator-notation/');
        await expect(nameInBar(page)).toHaveText('Recorders');
        await expect(nameInBar(page)).toBeInViewport({ ratio: 1 });
        await expect(page.locator('#stave-key')).toHaveValue('55');
        await expect(page.locator('#stave-time')).toHaveValue('4');
        await expect(page.locator('#stave-colours')).toBeChecked();
        await expect(page.locator('#btn-global-undo')).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Practise', exact: false }).first()).toBeVisible();
        // The one that is next is ringed yellow: Update, not Video.
        await expect(updateButton(page)).toHaveClass(/\bis-go\b/);
        await expect(page.locator('#btn-stave-video')).not.toHaveClass(/\bis-go\b/);

        await update(page);
        await expect(told(page)).toHaveText('Nothing in "Recorders" was changed.');
        expect(await partOf(page, 'Recorders')).toEqual(before);

        // A note in its last beat, where there was a rest: the five before it are as they were.
        await edit(page, 'Recorders');
        await pitchKey(page, 'G').click();
        await update(page);
        await expect(told(page)).toHaveText('"Recorders" is as you changed it in Notation.');
        await expect(undoButton(page), 'a step, for Undo to take back').toBeEnabled();
        const after = await partOf(page, 'Recorders');
        const events = (p: KeptPart) => (p.music.definition.events as { beats: number; degree?: number | null }[]).map((e) => [e.degree ?? null, e.beats]);
        expect([events(before).map(([, beats]) => beats), events(before)[5][0]]).toEqual([[1, 2, 1, 1, 2, 1], null]);
        expect([events(after).slice(0, 5), events(after)[5][1]]).toEqual([events(before).slice(0, 5), 1]);
        expect(events(after)[5][0], 'a note, and no rest').not.toBeNull();
        expect(after.music.definition).toMatchObject({ tonic: 55, tempo: 96, beatsPerBar: 4 });
        expect(after.shown).toEqual({ as: 'stave', colours: true, names: false });
    });

    test('Undo there goes back as far as the part, and not to an empty board', async ({ page }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        const undo = page.locator('#btn-global-undo');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        await undo.click();
        await expect.poll(() => tiles(page)).toBe(2);
        await expect(undo).toBeDisabled();
        await update(page);
        await expect(told(page)).toHaveText('Nothing in "Bells" was changed.');
    });

    test('a tune that is only looked at can be saved from its page, with its music', async ({ page }) => {
        const tune = staveBoard('Recorders.json', tuneOfSteps([[2, 1], [3, 2], [1, 1]], { tonic: 55 }), { tempo: 96 });
        await ensemble(page, [tune]);
        await edit(page, 'Recorders');
        const { resources } = await saveAnyway(page);
        expect(resources, 'one board, with its music').toHaveLength(1);
        expect(resources[0]).toMatchObject({ set: 'notation', definition: { tonic: 55, tempo: 96 } });
        expect(resources[0].stave).toEqual(tune.music.stave);
        expect(resources[0].definition.events.map((e: { beats: number }) => e.beats)).toEqual([1, 2, 1]);
    });

    test('a board of more cards than a page holds has all of them, in their order, on its pages', async ({ page }) => {
        const long = cardBoard('Long.json', 'syllables', Array.from({ length: 30 }, (_, i) => [i % 3 === 1 ? 'ta-di' : 'ta'] as const));
        await ensemble(page, [long]);
        const before = await partOf(page, 'Long');
        await edit(page, 'Long');
        const pages = await hook(page, 'getPages');
        expect(pages.map((p: { tiles: unknown[] }) => p.tiles.length)).toEqual([24, 6]);
        await update(page);
        await expect(told(page)).toHaveText('Nothing in "Long" was changed.');
        expect(await partOf(page, 'Long')).toEqual(before);
    });

    test('a part is laid on the grid last chosen for its kind of card; another one chosen there is no change to the part, and a card put on it after that is', async ({ page }) => {
        await ensemble(page, [cardBoard('Five.json', 'pitch', [['do', 1], ['re', 1], ['mi', 1], ['fa', 1], ['sol', 1]])]);
        const before = await kept(page);
        await page.evaluate(() => localStorage.setItem('seesong.make.grid.pitch', JSON.stringify({ across: 2, down: 2 })));
        const boxes = async () => (await hook(page, 'getPages')).map((p) => p.tiles.map(({ x, y, width, height }) => ({ x, y, width, height })));
        const grid = page.locator('#make-grid'), laidOn = async (across: number, down: number) => {
            const cells = boardCells({ across, down });
            await expect(grid).toHaveAccessibleName(`Grid: ${across} across, ${down} down`);
            expect(await boxes()).toEqual(across * down < 5 ? [cells.slice(0, across * down), cells.slice(0, 5 - across * down)] : [cells.slice(0, 5)]);
        };
        await edit(page, 'Five');
        await laidOn(2, 2);
        await expect(page.locator('#btn-global-undo'), 'there is nothing to undo').toBeDisabled();
        await grid.click();
        await page.locator('#grid-chooser').getByRole('button', { name: '3 across, 5 down', exact: true }).click();
        await laidOn(3, 5);
        await wayBack(page).click();
        await atEnsemble(page);
        expect(await kept(page), 'nothing was asked, and the piece is as it was').toEqual(before);
        await edit(page, 'Five');
        await laidOn(3, 5);
        await card(page, 'La').click();
        await expect.poll(() => tiles(page)).toBe(6);
        await update(page);
        expect((await partOf(page, 'Five')).music.definition.events).toHaveLength(6);
    });

    test('a copy of the part, and the same board in another place of the piece, keep the music they had: the one part that was opened is changed', async ({ page }) => {
        await ensemble(page);
        await headOf(page, 'Bells').click();
        await inspector(page).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Copy' }).click();
        await expect(heads(page)).toHaveCount(5);
        const before = (await kept(page))!;
        await edit(page, 'Bells');
        await card(page, 'La').click();
        await update(page);
        const after = (await kept(page))!;
        const changed = after.parts.filter((p, i) => JSON.stringify(p) !== JSON.stringify(before.parts[i])).map((p) => p.name);
        expect(changed).toEqual(['Bells']);
    });

    test('the browser\'s Back from the piece is the part\'s board as it was sent, and it can be changed and sent again', async ({ page }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await update(page);
        await page.goBack();
        await opened(page);
        await expect(nameInBar(page)).toHaveText('Bells');
        expect(await tiles(page)).toBe(3);
        await card(page, 'Sol').click();
        await update(page);
        await expect(told(page)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER.replace('3 beats', '2 beats')}`);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(4);
        await expect(heads(page), 'no part is added').toHaveCount(4);
    });
});

test.describe('nothing is lost or left behind without a word @ensemble-edit', () => {
    test('a double click on Update sends once; and a page that the browser kept as it was left still finds its part', async ({ page, context }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        // The page asked for does not come, so this one stays: as one does that the browser keeps whole for its Back.
        let asked = 0;
        await page.route('**/ensemble/', (route) => { asked++; return route.fulfill({ status: 204 }); });
        await updateButton(page).dblclick();
        await expect.poll(async () => (await slot(page))?.back ?? null).not.toBeNull();
        // Its piece takes the part, as the page that was asked for would have.
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await other.evaluate(([key, text]) => sessionStorage.setItem(key, text), [OPEN_KEY, (await page.evaluate((key) => sessionStorage.getItem(key)!, OPEN_KEY))] as const);
        await other.reload();
        await atEnsemble(other);
        await expect(told(other)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER}`);
        await other.close();
        expect(asked, 'the piece was asked for once').toBe(1);
        await page.unroute('**/ensemble/');
        // The browser shows the page again as it kept it, as its Back does: it takes presses again.
        await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });

        await card(page, 'Sol').click();
        await expect.poll(() => tiles(page)).toBe(4);
        await update(page);
        await expect(told(page)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER.replace('3 beats', '2 beats')}`);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(4);
        await expect(heads(page), 'no part is added').toHaveCount(4);
    });

    test('a part that comes back to a piece that has not got it changes nothing, and that is told; one that finds the page as it was left is taken in', async ({ page }) => {
        const GONE = '"Bells" is not in this piece any more, so nothing was changed. Your browser\'s Back goes to its board.';
        await ensemble(page);
        await edit(page, 'Bells');
        await wayBack(page).click();
        await atEnsemble(page);
        // The browser can show the page as it was left, and not load it again: it looks for what waits all the same.
        await sendBack(page);
        await Promise.all([page.waitForEvent('load'), page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); })]);
        await atEnsemble(page);
        await expect(told(page)).toHaveText('Nothing in "Bells" was changed.');

        await takeOut(page, 'Bells');
        const without = await kept(page);
        await sendBack(page);
        await page.reload();
        await atEnsemble(page);
        await expect(told(page)).toHaveText(GONE);
        await expect(told(page)).toHaveClass(/\brefused\b/);
        expect(await kept(page)).toEqual(without);
        // And where there is no piece on show at all.
        await page.getByRole('button', { name: /^New piece/ }).click();
        await sendBack(page);
        await page.reload();
        await atEnsemble(page);
        await expect(told(page)).toHaveText(GONE);
        expect(await kept(page)).toBeNull();
    });

    test('a board sent from another page while a part is on its way back: both are in the piece, and both are told', async ({ page }) => {
        const claps = cardBoard('Claps.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { instrument: 'drum', tempo: 72 });
        await ensemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [SENT_KEY, writeSent({ resource: claps.music, pictures: 0, sent: '2026-12-28T10:00:00.000Z' })] as const);
        await update(page);
        await expect(heads(page)).toHaveCount(5);
        await expect(told(page)).toHaveText(/^"Bells" is as you changed it in Pitch\. The piece goes on to the end of bar 3: "Bells" ends 3 beats before\. ".+" is added: a copy of your board\./);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(3);
    });

    test('the way back asks only where something was changed, and says that the piece is as it was; staying keeps the board, going leaves the piece alone', async ({ page }) => {
        await ensemble(page);
        const before = await kept(page);
        await edit(page, 'Bells');
        await wayBack(page).click();
        await atEnsemble(page);
        await expect(heads(page), 'nothing was changed: nothing was asked').toHaveCount(4);
        await expect(told(page)).toHaveCount(0);

        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await wayBack(page).click();
        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Go to Ensemble?');
        await expect(ask.body).toHaveText('"Bells" stays in your piece as it was. To keep what you changed here, stay and press Update.');
        // Staying is the main answer: it has the colour of the page's next step, as Update has, and going has not.
        const [stay, go, next] = await Promise.all([ask.cancel, ask.confirm, updateButton(page)].map((button) => button.evaluate((b) => getComputedStyle(b).backgroundColor)));
        expect([stay === next, go === next], 'Stay here is the one in the colour of Update').toEqual([true, false]);
        await expect(ask.cancel).toBeFocused();
        await ask.cancel.click();
        expect(await tiles(page)).toBe(3);
        await wayBack(page).click();
        await ask.confirm.click();
        await atEnsemble(page);
        expect(await kept(page)).toEqual(before);
        await expect(told(page)).toHaveCount(0);
    });

    test('what does not go back with the board is said before Update leaves: a picture of the teacher\'s own, and a video made here', async ({ page }) => {
        test.setTimeout(120_000);
        await ensemble(page);
        await edit(page, 'Bells');
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#make-own-picture').click();
        await (await chooser).setFiles([{ name: 'mine.png', mimeType: 'image/png', buffer: makePng(120, 120, () => [200, 60, 60]) }]);
        await expect.poll(() => tiles(page)).toBe(3);
        const ask = confirmDialog(page);
        await updateButton(page).click();
        await expect(ask.title).toHaveText('Update "Bells" in Ensemble?');
        await expect(ask.body).toHaveText('Your own picture does not go into the piece: only the cards do.');
        await ask.cancel.click();
        expect(new URL(page.url()).pathname).toBe('/resource-creator-pitch/');
        expect((await slot(page))!.back, 'nothing was sent').toBeNull();

        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await page.locator('#back-to-sync-from-result').click();
        await expect(updateButton(page), 'the part is still the part, and Update is still there').toBeVisible();
        await updateButton(page).click();
        await expect(ask.body).toHaveText('Your own picture does not go into the piece: only the cards do. The video made here is lost unless you have saved it.');
        await ask.confirm.click();
        await atEnsemble(page);
        await expect(told(page), 'the cards are what they were').toHaveText('Nothing in "Bells" was changed.');
    });

    test('a tempo, count-in, steady beat or key chosen for the video there: the key goes back with the part, and what the piece has of its own is said to be the piece\'s', async ({ page }) => {
        test.setTimeout(120_000);
        await ensemble(page, [cardBoard('Bells.json', 'pitch', [['do', 2], ['sol', 2]], { tempo: 60 })]);
        await edit(page, 'Bells');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await setAudio(page, { key: 62 });
        await setAudio(page, { beat: false });
        await page.locator('#back-to-sync-from-result').click();
        await updateButton(page).click();
        await confirmDialog(page).confirm.click();
        await atEnsemble(page);
        await expect(told(page)).toHaveText('"Bells" is as you changed it in Pitch. The piece keeps its own steady beat.');
        expect((await partOf(page, 'Bells')).music.definition.tonic).toBe(62);
        expect((await kept(page))!.tempo).toBe(60);
    });

    test('Start Over puts the part back as the piece has it; it does not empty the board or end the trip', async ({ page }) => {
        test.setTimeout(120_000);
        await ensemble(page);
        const before = await kept(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await page.locator('#result-view').getByRole('button', { name: 'Start Over' }).click();
        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('🔄 Start this part again?');
        await expect(ask.body).toHaveText('This puts the part back as it came here, or as you last sent it, and clears its video.');
        // The page has asked: the browser does not ask again as the page is loaded for it. (A question of its own would be
        // answered No here, and the page would stay as it is.)
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss(); });
        await Promise.all([page.waitForEvent('load'), ask.confirm.click()]);
        expect(asked).toEqual([]);
        await opened(page);
        await expect.poll(() => tiles(page)).toBe(2);
        await expect(nameInBar(page)).toHaveText('Bells');
        await update(page);
        await expect(told(page)).toHaveText('Nothing in "Bells" was changed.');
        expect(await kept(page)).toEqual(before);
    });

    // What a Create page fetches before it can lay a part on its board: the cards' pictures, or the script that lays them (or writes the tune).
    for (const [when, section, late] of [
        ['before the part\'s cards have come', 'pitch', /\/assets\/[^/]*\.jpg$/],
        ['before the page can lay out cards at all', 'pitch', /\/assets\/make-board-[^/]*\.js$/],
        ['before the page can write a tune at all', 'notation', /\/assets\/stave-maker-[^/]*\.js$/],
    ] as const) {
        test(`a project opened ${when} is what the page has: the part is let go, and its piece is as it was`, async ({ page }) => {
            const stave = section === 'notation';
            // The page's own: two notes, saved.
            await page.goto(`/resource-creator-${section}/`);
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            for (const name of ['Mi', 'Sol']) {
                if (stave) await pitchKey(page, name === 'Mi' ? 'E' : 'G').click();
                else await card(page, name).click();
            }
            if (!stave) await expect.poll(() => tiles(page)).toBe(2);
            const own = await saveAnyway(page);

            await ensemble(page, [stave ? staveBoard('Recorders.json', tuneOfSteps([[2, 1], [3, 2], [1, 1]], { tonic: 55 }), { tempo: 120 }) : cardBoard('Chime bars.json', 'pitch', [['do', 2], ['re', 1], ['do', 1]], { tempo: 120 })]);
            const before = await kept(page), name = before!.parts[0].name;
            let letGo = () => {};
            const held = new Promise<void>((resolve) => { letGo = resolve; }), asked: string[] = [];
            await page.route(late, async (route) => { asked.push(route.request().url()); await held; await route.continue(); });
            await choose(page, name);
            await editButton(page).click();
            await page.waitForFunction((at) => location.pathname === at && !!(window as any).__seesongTest, `/resource-creator-${section}/`);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect.poll(() => asked.length).toBeGreaterThan(0);
            await loadAndWait(page, JSON.stringify(own), { name: 'mine.json' });
            letGo();
            await expect(stave ? pitchKey(page, 'C') : page.locator('#resource-tray .tray-card').first()).toBeVisible();

            await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
            await expect(updateButton(page)).toHaveCount(0);
            expect(await slot(page), 'nothing waits in the tab').toBeNull();
            expect(new URL(page.url()).hash).toBe('');
            const { pages, resources } = await saveAnyway(page);
            expect({ pages, resources }, 'saved again, it is what was opened').toEqual({ pages: own.pages, resources: own.resources });
            await expect(page.locator('#audio-tempo'), 'and is not to be played at the part\'s tempo').toHaveValue('80');
            expect(await kept(page), 'the piece is as it was').toEqual(before);
        });
    }

    test('Update pressed while a card is still being drawn says so, and sends nothing; pressed again, the card goes too', async ({ page }) => {
        await ensemble(page);
        const before = await kept(page);
        await edit(page, 'Bells');
        const were = await tiles(page);
        await page.evaluate(() => {
            const held = new Promise<void>((resolve) => { (window as any).letGo = resolve; });
            window.Image = class extends window.Image {
                get src() { return super.src; }
                set src(from: string) { void held.then(() => { super.src = from; }); }
            };
        });
        await card(page, 'Mi').click();
        await updateButton(page).click();
        await expect(notice(page)).toHaveText('The board is not ready yet. Press Update again in a moment.');
        expect((await slot(page))!.back, 'nothing is on its way').toBeNull();
        await page.evaluate(() => (window as any).letGo());
        await expect.poll(() => tiles(page)).toBe(were + 1);
        await update(page);
        await expect(told(page)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER}`);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(were + 1);
        expect((await kept(page))!.parts.length).toBe(before!.parts.length);
    });

    test('a project opened from a file takes the part\'s place: the page is an ordinary one again, and its board a new part', async ({ page }) => {
        test.setTimeout(120_000);
        // A board of the page's own, made and saved there.
        await page.goto('/resource-creator-pitch/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await card(page, 'Do').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        const file = await saveProject(page);

        await ensemble(page);
        const before = await kept(page);
        await edit(page, 'Bells');
        await openFile(page, { name: file.name, mimeType: 'application/json', buffer: file.buffer });
        await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
        await expect(wayBack(page)).toHaveAccessibleName('Back to Pitch');
        await expect(page).toHaveTitle('Pitch: Create — See Song');
        expect(new URL(page.url()).hash).toBe('');
        expect(await slot(page), 'nothing waits for the piece').toBeNull();
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.getByRole('button', { name: 'Use in Ensemble', exact: true })).toBeVisible();
        await expect(updateButton(page)).toHaveCount(0);
        await expect(nameInBar(page)).toHaveText('Pitch: Create');
        expect(await kept(page)).toEqual(before);
    });

    test('a part taken out of the piece in another tab: Update says so beside the board, adds nothing, and the board can go as a new part', async ({ page, context }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await headOf(other, 'Bells').click();
        await inspector(other).getByRole('button', { name: 'More: move, copy or remove' }).click();
        await other.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(heads(other)).toHaveCount(3);
        const without = await kept(other);

        await updateButton(page).click();
        await expect(notice(page)).toHaveText('"Bells" is not in the piece in Ensemble any more. To add this board as a new part, press Ensemble.');
        await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
        expect(await tiles(page), 'the board is as it was').toBe(3);
        expect(await kept(page)).toEqual(without);
        expect(await slot(page)).toBeNull();
        // As a new part it goes the way any board does.
        const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click()]);
        await atEnsemble(tab);
        await expect(heads(tab)).toHaveCount(4);
    });

    test('and that new part has the name the part had, which the teacher gave it: not the name of its kind', async ({ page, context }) => {
        await ensemble(page, [cardBoard('Chimes.json', 'pitch', [['do', 2], ['sol', 2]]), cardBoard('Low.json', 'pitch', [['do', 4]])]);
        await edit(page, 'Chimes');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await takeOut(other, 'Chimes');
        await other.close();
        await updateButton(page).click();
        await expect(notice(page)).toHaveText('"Chimes" is not in the piece in Ensemble any more. To add this board as a new part, press Ensemble.');
        const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click()]);
        await atEnsemble(tab);
        await expect(tab.locator('.ens-head-name')).toHaveText(['Low', 'Chimes']);
        // A project opened on that page afterwards is no part of anyone's: its board is called what it is.
        await loadAndWait(page, cardBoard('Other.json', 'pitch', [['re', 1]]).text, { name: 'Other.json' });
        await page.locator('#back-to-sync-from-result').click().catch(() => undefined);
        await tab.close();
        const [next] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click()]);
        await atEnsemble(next);
        await expect(next.locator('.ens-head-name')).toHaveText(['Low', 'Chimes', 'Bells']);
    });

    test('a tune put into a time the piece cannot have is refused beside the stave, where it can be put right; then it goes', async ({ page }) => {
        const four = (name: string) => staveBoard(name, tuneOfSteps([[-2, 1], [-1, 1], [0, 1], [5, 1]]));
        await ensemble(page, [four('One.json'), four('Two.json')]);
        const before = await kept(page);
        await edit(page, 'Two');
        await page.locator('#stave-time').selectOption('3');
        await updateButton(page).click();
        await expect(staveNotice(page)).toHaveText('"Two" is written in 3 beats in a bar now, and "One" in 4 beats in a bar. The parts of a piece share its time, so the piece has not been changed.');
        await expect(staveNotice(page)).toBeInViewport({ ratio: 1 });
        await expect(page.locator('body'), 'the part is still open').toHaveClass(/\bhas-part\b/);
        expect(await kept(page)).toEqual(before);
        await page.locator('#stave-time').selectOption('4');
        await pitchKey(page, 'G').click();
        await update(page);
        await expect(told(page)).toHaveText('"Two" is as you changed it in Notation.');
    });

    test('a browser with no room: Edit says so and stays, and so does Update', async ({ page }) => {
        const full = () => page.evaluate((key) => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (this: Storage, k: string, v: string) { if (k === key) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); set.call(this, k, v); };
        }, OPEN_KEY);
        await ensemble(page);
        await full();
        await headOf(page, 'Bells').click();
        await editButton(page).click();
        await expect(told(page)).toHaveText('"Bells" cannot be opened: this browser has no room to send it.');
        await expect(told(page)).toHaveClass(/\brefused\b/);
        expect(new URL(page.url()).pathname).toBe(ENSEMBLE);

        await page.reload();
        await atEnsemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await full();
        await updateButton(page).click();
        await expect(notice(page)).toHaveText('Not updated: this browser has no room to send it. Your piece is as it was.');
        expect(await tiles(page)).toBe(3);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(2);
    });
});

test.describe('the address, and what cannot be opened @ensemble-edit', () => {
    test('an address that says a part is open where none waits, or one of another page\'s, is an ordinary page, and says how a part is opened', async ({ page }) => {
        const NONE = 'No part is open in this tab, so this is a new board. To open one, press Edit on it in Ensemble.';
        const ordinary = async (section: string) => {
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect(notice(page)).toHaveText(NONE);
            expect(new URL(page.url()).hash, 'the address says no more that a part is open').toBe('');
            await expect(page).toHaveTitle(`${section}: Create — See Song`);
            await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
            expect(await tiles(page)).toBe(0);
        };
        await page.goto('/resource-creator-pitch/#part');
        await ordinary('Pitch');
        // A part of bells waits; the address of Rhythm's page has none of its own.
        await ensemble(page);
        await edit(page, 'Bells');
        await page.goto('/resource-creator-rhythm/#part');
        await ordinary('Rhythm');
        // And damaged: refused in words.
        await page.evaluate((key) => sessionStorage.setItem(key, 'hello'), OPEN_KEY);
        await page.goto('/resource-creator-pitch/#part');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(notice(page)).toHaveText('The part could not be opened, so this is a new board. What was opened is not a part of a piece.');
    });

    test('an ordinary Create page fetches nothing for this, and says nothing of a part', async ({ page }) => {
        const asked: string[] = [];
        page.on('request', (r) => { asked.push(new URL(r.url()).pathname); });
        for (const section of ['pitch', 'notation']) {
            await page.goto(`/resource-creator-${section}/`);
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect(page.getByRole('button', { name: 'Use in Ensemble', exact: true })).toBeVisible();
            await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
        }
        expect(asked.filter((p) => /open-part/.test(p))).toEqual([]);
        await ensemble(page);
        await edit(page, 'Bells');
        expect(asked.filter((p) => /open-part/.test(p)), 'where one is open, it is fetched').toHaveLength(1);
    });

    test('stave cards, which no page makes now: Edit is off, and a press says why and where to make it again', async ({ page }) => {
        await ensemble(page, [cardBoard('Old.json', 'notation', [['staff-c4', 1], ['staff-e4', 3]])]);
        await headOf(page, 'Old').click();
        await expect(editButton(page)).toHaveAccessibleName('Edit "Old" in Notation');
        await expect(editButton(page)).toHaveAttribute('aria-disabled', 'true');
        await editButton(page).dispatchEvent('click');
        await expect(told(page)).toHaveText('"Old" was made from stave cards, which no page makes any more. Make it again on Notation\'s stave, or in Pitch with written note cards.');
        await expect(told(page)).toHaveClass(/\brefused\b/);
        expect(new URL(page.url()).pathname).toBe(ENSEMBLE);
        await expect(undoButton(page), 'the one step there is is the board brought in').toBeEnabled();
    });

    test('a piece this device could not keep is not left: it would not be here to come back to', async ({ page }) => {
        await page.goto(ENSEMBLE);
        await atEnsemble(page);
        await page.evaluate((key) => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (this: Storage, k: string, v: string) { if (k === key) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); set.call(this, k, v); };
        }, KEPT);
        await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        await headOf(page, 'Bells').click();
        await editButton(page).click();
        await expect(told(page).filter({ hasText: 'cannot be opened' })).toHaveText('"Bells" cannot be opened: this device could not keep the piece, so it would not be here to come back to.');
        expect(new URL(page.url()).pathname).toBe(ENSEMBLE);
        expect(await slot(page)).toBeNull();
    });

    test('nor is one that the device has only as it was put away before, with no room to be the one on show', async ({ page }) => {
        // A device with so much room and no more, once that is said.
        await page.addInitScript(() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (this: Storage, name: string, text: string) {
                const most = (window as any).__room, others = Object.keys(this).filter((k) => k !== name).reduce((n, k) => n + this.getItem(k)!.length, 0);
                if (most !== undefined && others + text.length > most) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
                set.call(this, name, text);
            };
        });
        const fresh = page.getByRole('button', { name: /^New piece/ });
        await ensemble(page);
        await fresh.click();
        expect(await kept(page), 'the example is put away').toBeNull();
        await page.evaluate(() => { (window as any).__room = Object.keys(localStorage).reduce((n, k) => n + localStorage.getItem(k)!.length, 100); });
        await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        expect(await kept(page), 'opened again it is the same piece, which the device has, but not on show').toBeNull();
        await headOf(page, 'Bells').click();
        await editButton(page).click();
        await expect(told(page).filter({ hasText: 'cannot be opened' })).toHaveText('"Bells" cannot be opened: this device could not keep the piece, so it would not be here to come back to.');
        expect(new URL(page.url()).pathname).toBe(ENSEMBLE);
        expect(await slot(page)).toBeNull();
    });
});

test.describe('how it is seen @ensemble-edit', () => {
    for (const [held, size] of [['upright', { width: 390, height: 640 }], ['on its side', { width: 844, height: 390 }]] as const) {
        test(`a part that comes back is told where Undo is, both in sight, though it is the last of many: a phone ${held}`, async ({ page }) => {
            await page.setViewportSize(size);
            await ensemble(page, ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'].map((name) => cardBoard(`${name}.json`, 'syllables', [['ta'], ['ta-di']], { instrument: 'drum' })));
            await edit(page, 'Seven');
            await card(page, 'Ta').click();
            await expect.poll(() => tiles(page)).toBe(3);
            await update(page);
            await expect(told(page)).toHaveText('"Seven" is as you changed it in Rhythm.');
            await expect(told(page)).toBeInViewport({ ratio: 1 });
            await expect(undoButton(page), 'what takes the change back').toBeInViewport({ ratio: 1 });
            // No settings are opened over the lanes and the notes under them; the lane has the focus, and Enter opens them.
            await expect(inspector(page)).toBeHidden();
            await expect(headOf(page, 'Seven')).toBeFocused();
            await page.keyboard.press('Enter');
            await expect(editButton(page)).toBeFocused();
        });
    }

    test('Edit is the first of the part\'s buttons, with the picture of the page it goes to; opened with the keyboard, a part\'s settings begin there', async ({ page }) => {
        await ensemble(page);
        for (const [name, section] of [['Drum', 'rhythm'], ['Tune', 'notation'], ['Bells', 'pitch'], ['Fruit', 'rhythm']] as const) {
            await choose(page, name);
            const first = inspector(page).locator('.ens-insp-do button').first();
            await expect(first).toHaveText('Edit');
            const src = (await first.locator('img').getAttribute('src'))!;
            const bytes = src.startsWith('data:') ? src.slice(src.indexOf(',') + 1) : (await (await page.request.get(src)).body()).toString('base64');
            expect(bytes, `${name}: ${section}'s own picture`).toBe((await readFile(`src/hub/icons/${section}.png`)).toString('base64'));
        }
        await page.keyboard.press('Escape');
        await headOf(page, 'Bells').focus();
        await page.keyboard.press('Enter');
        await expect(editButton(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await opened(page);
        await expect(nameInBar(page)).toHaveText('Bells');
    });

    test('beside what is said of two keys, the part to change can be opened where it was made: the third way, with leaving it as it is and trying another key', async ({ page }) => {
        await ensemble(page);
        // The tune's own page has the key the bells are in. The bells' page has not got the tune's: so it is the tune that is
        // offered to be changed, beside the bells' being tried in its key.
        await expect(page.locator('.ens-try')).toHaveText('Try "Bells" in G');
        const adapt = page.locator('.ens-adapt');
        await expect(adapt).toHaveText('Edit "Tune"');
        await expect(adapt).toHaveAccessibleName('Edit "Tune" in Notation');
        // Level with what may be tried, and as easy to press.
        const [one, two] = [(await page.locator('.ens-try').boundingBox())!, (await adapt.boundingBox())!];
        expect(Math.abs(one.y - two.y)).toBeLessThanOrEqual(1);
        expect(two.height).toBeGreaterThanOrEqual(44);
        const before = await kept(page);
        await adapt.click();
        await opened(page);
        await expect(nameInBar(page)).toHaveText('Tune');
        expect(new URL(page.url()).pathname).toBe('/resource-creator-notation/');
        expect(await kept(page), 'nothing was moved for it').toEqual(before);
    });

    const LONG = 'The glockenspiel group by the window, answering at the end';
    for (const [kind, board] of [
        ['cards', cardBoard('Group.json', 'pitch', [['do', 2], ['sol', 2]])],
        ['the stave', staveBoard('Group.json', tuneOfSteps([[-2, 1], [-1, 1], [0, 1], [5, 1]]))],
    ] as const) {
        test(`a long name, over a board of ${kind}: never over the logo or the tools or past the side of the page, and whole under the pointer`, async ({ page }) => {
            await ensemble(page, [board]);
            await headOf(page, 'Group').click();
            await inspector(page).getByRole('button', { name: 'Settings: name, look and sound' }).click();
            const box = inspector(page).getByRole('textbox', { name: 'Name' });
            await box.fill(LONG);
            await box.press('Tab');
            await editButton(page).click();
            await opened(page);
            await expect(nameInBar(page)).toHaveText(LONG);
            await expect(nameInBar(page)).toHaveAttribute('title', LONG);
            for (const width of [1280, 1024, 820, 390, 320]) {
                await page.setViewportSize({ width, height: 800 });
                const at = await page.evaluate(() => {
                    const of = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
                    return { name: of('#make-title'), logo: of('.app-bar .header'), tools: of('.global-control-bar'), over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
                });
                const clear = (a: typeof at.name, b: typeof at.name) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
                expect(at.over, `${width}: no wider than the window`).toBeLessThanOrEqual(0);
                expect(at.name.left, `${width}`).toBeGreaterThanOrEqual(0);
                expect(at.name.right, `${width}`).toBeLessThanOrEqual(width);
                expect(at.name.right - at.name.left, `${width}: there is room to read some of it`).toBeGreaterThan(150);
                expect(clear(at.name, at.logo), `${width}: clear of the logo`).toBe(true);
                expect(clear(at.name, at.tools), `${width}: clear of the tools`).toBe(true);
            }
        });
    }
});

// A piece may be open in two tabs of one browser: Use in Ensemble on a Create page opens a tab for it, and a teacher may
// have opened another by hand. What each of them does is on the one device (src/ensemble/pieces.ts has the rule; the page
// looks whether it is behind when it is come back to, and before it is left by Edit).
test.describe('a piece that is open in two tabs @ensemble-edit', () => {
    const tempo = (page: Page) => page.getByLabel('Tempo', { exact: true });
    const title = (page: Page) => page.getByLabel('Name of the piece');
    /** A tab is come back to: the browser says that it is in sight again, and has the focus. */
    const comeBackTo = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    /** The names of the pieces that the device keeps put away. */
    const putAway = (page: Page): Promise<string[]> => page.evaluate(() => (JSON.parse(localStorage.getItem('seesong.ensemble.aside') ?? '[]') as string[]).map((text) => JSON.parse(text).piece.title));
    async function type(box: ReturnType<typeof tempo>, text: string): Promise<void> {
        await box.fill(text);
        await box.press('Enter');
    }
    /** A second tab on the piece that the first has. */
    async function second(page: Page): Promise<Page> {
        const other = await page.context().newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await expect(heads(other)).toHaveCount(4);
        return other;
    }

    test('come back to, a tab that is behind asks to be loaded again once, though the browser says twice that it was come back to', async ({ page }) => {
        await ensemble(page);
        const other = await second(page);
        await type(tempo(page), '96');
        await expect.poll(async () => (await kept(page))!.tempo).toBe(96);
        // Asked twice, the browser drops the first request and sends another.
        const asked: string[] = [];
        other.on('request', (request) => { if (request.isNavigationRequest()) asked.push(new URL(request.url()).pathname); });
        await Promise.all([other.waitForEvent('load'), comeBackTo(other)]);
        await atEnsemble(other);
        await expect(tempo(other)).toHaveValue('96');
        expect(asked).toEqual([ENSEMBLE]);
    });
    test('the tab that is behind is loaded again when it is come back to, and shows what the other did', async ({ page }) => {
        await ensemble(page);
        const other = await second(page);
        await type(tempo(page), '96');
        await expect.poll(async () => (await kept(page))!.tempo).toBe(96);
        await expect(tempo(other), 'it has not been come back to yet').toHaveValue('80');
        await Promise.all([other.waitForEvent('load'), comeBackTo(other)]);
        await atEnsemble(other);
        await expect(tempo(other)).toHaveValue('96');
        await expect(told(other)).toHaveCount(0);
        // Come back to with nothing done elsewhere since, it is left as it is.
        await other.evaluate(() => { (window as any).same = true; });
        await comeBackTo(other);
        await other.waitForTimeout(900);
        expect(await other.evaluate(() => (window as any).same), 'the same page still').toBe(true);
    });

    test('a tab that is behind is not loaded again while it plays; once it has stopped, it is', async ({ page }) => {
        await ensemble(page);
        const other = await second(page), play = other.locator('.ens-play');
        const playing = () => other.evaluate(() => (window as any).__seesongTest.ensemble.playing().playing);
        await type(tempo(page), '96');
        await expect.poll(async () => (await kept(page))!.tempo).toBe(96);
        await play.click();
        await expect.poll(playing).toBe(true);
        await other.evaluate(() => { (window as any).same = true; });
        await comeBackTo(other);
        await other.waitForTimeout(900);
        expect(await other.evaluate(() => (window as any).same), 'the same page still').toBe(true);
        expect(await playing(), 'and it plays on').toBe(true);
        await play.click();
        await expect.poll(playing).toBe(false);
        await Promise.all([other.waitForEvent('load'), comeBackTo(other)]);
        await atEnsemble(other);
        await expect(tempo(other)).toHaveValue('96');
    });

    test('a tab that is behind is not loaded again with something typed in it that its piece has not been given: it is there still, and is taken once it is finished, as any change to the two is', async ({ page }) => {
        await ensemble(page);
        const other = await second(page);
        // Part of the way through the piece's name, the teacher goes to the first tab, and changes the tempo there.
        await title(other).fill('Harvest');
        await type(tempo(page), '96');
        await expect.poll(async () => (await kept(page))!.tempo).toBe(96);
        await other.evaluate(() => { (window as any).same = true; });
        await comeBackTo(other);
        await other.waitForTimeout(900);
        expect(await other.evaluate(() => (window as any).same), 'the same page still').toBe(true);
        await expect(title(other)).toHaveValue('Harvest');
        await expect(title(other)).toBeFocused();
        await title(other).pressSequentially(' song');
        await title(other).press('Enter');
        await expect(told(other).filter({ hasText: 'Another tab' })).toContainText('Another tab has changed this piece too. That one, "Example piece", is put away');
        expect((await kept(other))!.title).toBe('Harvest song');
    });

    test('changed without that, the two are two pieces from then on: neither is written over the other, and that is told', async ({ page }) => {
        await ensemble(page);
        const other = await second(page);
        await type(tempo(page), '96');
        await expect.poll(async () => (await kept(page))!.tempo).toBe(96);
        await type(tempo(other), '120');
        await expect(told(other).filter({ hasText: 'Another tab' })).toContainText('Another tab has changed this piece too. That one, "Example piece", is put away: press Undo until it is back.');
        expect((await kept(other))!.tempo, 'the piece on show there is this tab\'s').toBe(120);
        // The other's is not lost: Undo comes to it, as is told.
        let presses = 0;
        while ((await tempo(other).inputValue()) !== '96' && presses < 4) { await undoButton(other).click(); presses += 1; }
        await expect(tempo(other)).toHaveValue('96');
    });

    test('Edit in a tab whose piece another tab has put another in the place of: the piece is on show on the device again before the page is left, and its part comes back to it', async ({ page }) => {
        await ensemble(page);
        const other = await second(page);
        // The first names its piece. The second, loaded before that, begins another: that is the one the device has on show.
        await type(title(page), 'My concert piece');
        await expect.poll(async () => (await kept(page))!.title).toBe('My concert piece');
        await other.getByRole('button', { name: /^New piece/ }).click();
        await pressExample(other);
        await expect(heads(other)).toHaveCount(4);
        await type(title(other), 'Second piece');
        await expect.poll(async () => (await kept(other))!.title).toBe('Second piece');

        await edit(page, 'Bells');
        expect((await kept(page))!.title, 'the piece the part is of is the one on show on the device').toBe('My concert piece');
        expect(await putAway(page), 'and the other tab\'s is put away, not lost').toContain('Second piece');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        await update(page);
        await expect(told(page)).toHaveText(`"Bells" is as you changed it in Pitch. ${LONGER}`);
        await expect(title(page)).toHaveValue('My concert piece');
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(3);
        expect(await putAway(page)).toContain('Second piece');
    });

    test('the tab is Ensemble\'s again once its part has come back: the next board sent comes to it, and no tab more is opened', async ({ page, context }) => {
        await page.goto('/resource-creator-syllables/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await card(page, 'Ta').click();
        await expect.poll(() => tiles(page)).toBe(1);
        const [piece] = await Promise.all([context.waitForEvent('page'), page.locator('#btn-make-ensemble').click()]);
        await atEnsemble(piece);
        await expect(heads(piece)).toHaveCount(1);
        const name = (await piece.locator('.ens-head-name').textContent())!;

        // Its part opened there, changed, and put back: the page that came gave up the tab's name, and Ensemble has it again.
        await edit(piece, name);
        await card(piece, 'Ta di').click();
        await expect.poll(() => tiles(piece)).toBe(2);
        await update(piece);
        await expect(heads(piece)).toHaveCount(1);

        // The next board sent from the first tab comes into that piece, in that tab.
        await card(page, 'Ta di').click();
        await expect.poll(() => tiles(page)).toBe(2);
        await page.locator('#btn-make-ensemble').click();
        await expect(heads(piece)).toHaveCount(2);
        expect(context.pages(), 'the two tabs there were').toHaveLength(2);
        expect((await kept(piece))!.parts.map((p) => p.music.definition.events.length)).toEqual([2, 2]);
    });

    test('Use in Ensemble pressed on a Create page does not take away the tab in which a part is open, with what was changed on it', async ({ page, context }) => {
        // A board of syllables sent from its Create page: Ensemble opens beside it, in a tab named for it.
        await page.goto('/resource-creator-syllables/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await card(page, 'Ta').click();
        await expect.poll(() => tiles(page)).toBe(1);
        const [piece] = await Promise.all([context.waitForEvent('page'), page.locator('#btn-make-ensemble').click()]);
        await atEnsemble(piece);
        await expect(heads(piece)).toHaveCount(1);
        const name = (await piece.locator('.ens-head-name').textContent())!;

        // Its part opened there, and changed: two cards more, not sent back yet.
        await edit(piece, name);
        await card(piece, 'Ta di').click();
        await card(piece, 'Ta').click();
        await expect.poll(() => tiles(piece)).toBe(3);

        // The next board sent from the first tab opens Ensemble in a tab of its own: the part's page stays as it is.
        await card(page, 'Ta di').click();
        await expect.poll(() => tiles(page)).toBe(2);
        const [third] = await Promise.all([context.waitForEvent('page'), page.locator('#btn-make-ensemble').click()]);
        await atEnsemble(third);
        await expect(heads(third)).toHaveCount(2);
        expect(new URL(piece.url()).pathname, 'the part\'s page is where it was').toBe('/resource-creator-syllables/');
        expect(await tiles(piece)).toBe(3);

        // Update there: the piece has the part as it was changed, and the board that was sent meanwhile.
        await update(piece);
        await expect(heads(piece)).toHaveCount(2);
        expect((await kept(piece))!.parts.map((p) => p.music.definition.events.length)).toEqual([3, 2]);
        // And the tab that is behind now is loaded again when it is come back to.
        await Promise.all([third.waitForEvent('load'), comeBackTo(third)]);
        await atEnsemble(third);
        expect((await third.evaluate((key) => JSON.parse(localStorage.getItem(key)!).piece.parts.map((p: { music: { definition: { events: unknown[] } } }) => p.music.definition.events.length), KEPT))).toEqual([3, 2]);
        await expect(heads(third)).toHaveCount(2);
    });
});

// What was changed in a part and not sent back is in no piece, and goes with the page. Every way out of the page asks
// first, and Update shows that it was taken (src/workspace/open-part.ts; the questions are the page's, in index.tsx).
test.describe('a changed part is not left behind unasked @ensemble-edit', () => {
    const STAYS = '"Bells" stays in your piece as it was. To keep what you changed here, stay and press Update.';
    /** A part of bells with a card more than its piece has. */
    async function changed(page: Page): Promise<void> {
        await ensemble(page);
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
    }
    /** What the browser itself asks from now on, each question answered No: the page stays. */
    function browserAsks(page: Page): string[] {
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss(); });
        return asked;
    }

    test('the browser\'s own ways out ask too, while there is something to lose: the page loaded again, and its Back; a yes to the page\'s own question is not asked about again', async ({ page }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        const asked = browserAsks(page);
        // Nothing changed yet: nothing asks.
        await page.reload();
        await opened(page);
        expect(asked).toEqual([]);
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        await page.evaluate(() => { location.reload(); });
        await expect.poll(() => asked).toEqual(['beforeunload']);
        await page.evaluate(() => { history.back(); });
        await expect.poll(() => asked).toEqual(['beforeunload', 'beforeunload']);
        expect(await tiles(page), 'the page stayed, with the card').toBe(3);
        await expect(updateButton(page)).toBeVisible();
        // The page's own way out asks in its own words, and its yes is the answer.
        await wayBack(page).click();
        await confirmDialog(page).confirm.click();
        await atEnsemble(page);
        expect(asked).toEqual(['beforeunload', 'beforeunload']);
        // Update itself is not a way of losing anything.
        await edit(page, 'Bells');
        await card(page, 'Mi').click();
        await expect.poll(() => tiles(page)).toBe(3);
        await update(page);
        expect(asked).toEqual(['beforeunload', 'beforeunload']);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(3);
    });

    test('a yes to a question that leaves nothing, as Clear asks one, is no yes to leaving: the browser asks straight after it', async ({ page }) => {
        await changed(page);
        const asked = browserAsks(page);
        await page.locator('#btn-clear-page').click();
        await confirmDialog(page).confirm.click();
        await page.evaluate(() => { location.reload(); });
        await expect.poll(() => asked).toEqual(['beforeunload']);
        expect(await tiles(page), 'the page stayed, cleared').toBe(0);
        await expect(updateButton(page)).toBeVisible();
    });

    test('opening a project over a changed part asks first, in the same words; staying keeps the board, and going on opens the chooser', async ({ page }) => {
        await changed(page);
        const load = page.locator('#btn-global-load'), ask = confirmDialog(page);
        let choosers = 0;
        page.on('filechooser', () => { choosers += 1; });
        await load.click();
        await expect(ask.title).toHaveText('Open another project?');
        await expect(ask.body).toHaveText(STAYS);
        expect(choosers, 'nothing is chosen before the answer').toBe(0);
        await ask.cancel.click();
        expect(await tiles(page)).toBe(3);
        await expect(page.locator('body')).toHaveClass(/\bhas-part\b/);
        const chooser = page.waitForEvent('filechooser');
        await load.click();
        await ask.confirm.click();
        const other = cardBoard('Other.json', 'pitch', [['re', 1]]);
        await (await chooser).setFiles([{ name: other.name, mimeType: 'application/json', buffer: Buffer.from(other.text) }]);
        await expect(page.locator('body')).not.toHaveClass(/\bhas-part\b/);
        expect(choosers).toBe(1);
        // A part that is as its piece has it is let go without a question, as before.
        await ensemble(page);
        await edit(page, 'Bells');
        const again = page.waitForEvent('filechooser');
        await load.click();
        await again;
        await expect(ask.overlay).toHaveCount(0);
    });

    test('on the video of a part its name is still in the bar, and the question before leaving says where Update is', async ({ page }) => {
        test.setTimeout(120_000);
        await changed(page);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await expect(nameInBar(page)).toHaveText('Bells');
        await expect(nameInBar(page)).toBeInViewport({ ratio: 1 });
        await expect(updateButton(page), 'Update is on the board').toBeHidden();
        await wayBack(page).click();
        const ask = confirmDialog(page);
        await expect(ask.body).toHaveText('"Bells" stays in your piece as it was. To keep what you changed here, stay, press Back, and then Update. The video made here is lost unless you have saved it.');
        await ask.cancel.click();
        await page.locator('#back-to-sync-from-result').click();
        await expect(updateButton(page)).toBeVisible();
        await expect(nameInBar(page)).toHaveText('Bells');
    });

    for (const [held, size] of [['upright', { width: 390, height: 844 }], ['small', { width: 360, height: 640 }]] as const) {
        test(`on a phone (${held}) the part's page opens with Update and the top of its board in the window`, async ({ page }) => {
            await page.setViewportSize(size);
            await ensemble(page);
            await edit(page, 'Bells');
            await expect(updateButton(page)).toBeInViewport({ ratio: 1 });
            await expect.poll(async () => (await page.locator('#define-canvas').boundingBox())!.y, 'the board begins in the window, with room for its first cards').toBeLessThan(size.height - 88);
            await expect(nameInBar(page)).toHaveText('Bells');
        });
    }

    test('a part that another tab has changed since it was opened is not called gone: Update asks, and puts this board in its place only on a yes', async ({ page, context }) => {
        await changed(page);
        // The same part, opened in another tab, changed there and sent back.
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await edit(other, 'Bells');
        await card(other, 'Sol').click();
        await expect.poll(() => tiles(other)).toBe(3);
        await update(other);
        const theirs = (await partOf(other, 'Bells')).music.definition.events;
        expect(theirs).toHaveLength(3);
        await other.close();

        await updateButton(page).click();
        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Update "Bells" in Ensemble?');
        await expect(ask.body).toHaveText('"Bells" has been changed in your piece since it came here. Update puts this board in its place, and Undo in Ensemble brings the other back.');
        await ask.cancel.click();
        await expect(page.locator('body'), 'it is the part\'s page still').toHaveClass(/\bhas-part\b/);
        expect((await partOf(page, 'Bells')).music.definition.events, 'and the piece has the other tab\'s').toEqual(theirs);
        await updateButton(page).click();
        await ask.confirm.click();
        await atEnsemble(page);
        await expect(told(page)).toHaveText('"Bells" is as you changed it in Pitch.');
        const ours = (await partOf(page, 'Bells')).music.definition.events;
        expect(ours).toHaveLength(3);
        expect(ours).not.toEqual(theirs);
        await expect(heads(page), 'no second part of that name').toHaveCount(4);
        await undoButton(page).click();
        expect((await partOf(page, 'Bells')).music.definition.events, 'Undo brings the other back').toEqual(theirs);
    });

    test('Update that is taken says so, and until the page has gone a card pressed is not put on; come back to, the page is one to work on again', async ({ page }) => {
        await changed(page);
        // The page asked for does not come, so this one stays, as on a slow line.
        await page.route('**/ensemble/', (route) => route.fulfill({ status: 204 }));
        await updateButton(page).click();
        await expect(notice(page)).toHaveText('Putting "Bells" back in your piece...');
        await card(page, 'Sol').click();
        await page.keyboard.press('Delete');
        await page.waitForTimeout(300);
        expect(await tiles(page), 'nothing was put on, or taken off').toBe(3);
        await expect(notice(page), 'and what is said stays in sight').toHaveText('Putting "Bells" back in your piece...');
        expect((await slot(page))!.back, 'it is on its way').not.toBeNull();
        // The browser shows the page again as it kept it.
        await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
        await card(page, 'Sol').click();
        await expect.poll(() => tiles(page)).toBe(4);
        await page.unroute('**/ensemble/');
        await update(page);
        expect((await partOf(page, 'Bells')).music.definition.events).toHaveLength(4);
    });

    test('where the piece has not come ten seconds after Update, the page is one to work on again', async ({ page }) => {
        await changed(page);
        await page.route('**/ensemble/', (route) => route.fulfill({ status: 204 }));
        await updateButton(page).click();
        await expect(notice(page)).toHaveText('Putting "Bells" back in your piece...');
        await page.waitForTimeout(8000);
        await card(page, 'Sol').click();
        await page.waitForTimeout(300);
        expect(await tiles(page), 'not yet').toBe(3);
        await page.waitForTimeout(2500);
        await card(page, 'Sol').click();
        await expect.poll(() => tiles(page)).toBe(4);
    });

    test('a part that was changed in its piece by another tab, in the moment this one was on its way back, is left as it is there, and that is told', async ({ page, context }) => {
        await ensemble(page);
        await edit(page, 'Bells');
        // The same part, opened in another tab, changed there and sent back.
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        await edit(other, 'Bells');
        await card(other, 'Sol').click();
        await expect.poll(() => tiles(other)).toBe(3);
        await update(other);
        const theirs = (await partOf(other, 'Bells')).music.definition.events;
        await other.close();
        // This tab's board is on its way back, as Update leaves it: the piece's page finds another board in its place.
        await sendBack(page);
        await page.goto(ENSEMBLE);
        await atEnsemble(page);
        await expect(told(page)).toHaveText('"Bells" has been changed here since it was opened, so it was left as it is. Your browser\'s Back goes to its board.');
        expect((await partOf(page, 'Bells')).music.definition.events, 'the piece has the other tab\'s').toEqual(theirs);
        await expect(heads(page)).toHaveCount(4);
    });

    test('a board the piece could not take when it came: Edit on another part says what that would lose before it goes, and the board\'s own page asks before it is left', async ({ page, context }) => {
        await changed(page);
        const other = await context.newPage();
        await other.goto(ENSEMBLE);
        await atEnsemble(other);
        // Update is on its way when the part is taken out of the piece in the other tab.
        let letGo = () => {};
        const held = new Promise<void>((resolve) => { letGo = resolve; });
        await page.route('**/ensemble/', async (route) => { await held; await route.continue(); });
        // (A press that sends the page elsewhere is done only when the page has gone, so it is not waited for here: that the
        // piece's page was asked for says Update was taken.)
        const asked = page.waitForRequest('**/ensemble/');
        const pressed = updateButton(page).click();
        await asked;
        await takeOut(other, 'Bells');
        await other.close();
        letGo();
        await pressed;
        await atEnsemble(page);
        await page.unroute('**/ensemble/');
        await expect(told(page)).toHaveText('"Bells" is not in this piece any more, so nothing was changed. Your browser\'s Back goes to its board.');

        await headOf(page, 'Tune').click();
        await editButton(page).click();
        await expect(told(page).filter({ hasText: 'What you changed' })).toHaveText('What you changed in "Bells" is not in the piece, and opening "Tune" now loses it. Your browser\'s Back goes to its board. To open "Tune" all the same, press Edit again.');
        expect(new URL(page.url()).pathname, 'the page is not left at the first press').toBe(ENSEMBLE);
        expect((await slot(page))!.name, 'and the board waits in the tab still').toBe('Bells');

        await page.goBack();
        await opened(page);
        expect(await tiles(page)).toBe(3);
        await wayBack(page).click();
        const ask = confirmDialog(page);
        await expect(ask.body).toHaveText(STAYS);
        await ask.cancel.click();
        // Pressed again on the piece's page, Edit goes.
        await wayBack(page).click();
        await ask.confirm.click();
        await atEnsemble(page);
        await headOf(page, 'Tune').click();
        await editButton(page).click();
        await editButton(page).click();
        await opened(page);
        await expect(nameInBar(page)).toHaveText('Tune');
    });

    test('a part of cards saved as a file from its page has its tempo, its sound, its count-in and its key, with no video made there', async ({ page }) => {
        const hands = cardBoard('Hands.json', 'handsigns', [['hand-do', 1], ['hand-mi', 1], ['hand-do-high', 2]], { tempo: 112, tonic: 63, sound: 'organ', countIn: 2 });
        await ensemble(page, [hands]);
        const before = await partOf(page, 'Hands');
        expect(before.music.definition).toMatchObject({ tempo: 112, tonic: 63 });
        await edit(page, 'Hands');
        await card(page, 'Sol').click();
        await expect.poll(() => tiles(page)).toBe(4);
        const file = await saveProject(page);
        expect(file.json.settings?.view ?? file.json.currentView, 'saved with its board on show').toBe('define-symbols-view');
        // Brought into a new piece, it is the board as it stands, heard as the part was.
        await page.goto(ENSEMBLE);
        await atEnsemble(page);
        await page.getByRole('button', { name: /^New piece/ }).click();
        await page.locator('#ens input[type=file][multiple]').setInputFiles([{ name: 'Saved hands.json', mimeType: 'application/json', buffer: file.buffer }]);
        await expect(heads(page)).toHaveCount(1);
        const after = await partOf(page, 'Saved hands');
        expect(after.music.definition.events).toHaveLength(4);
        expect(after.music.definition).toMatchObject({ tempo: 112, tonic: 63 });
        expect(after.sound).toEqual(before.sound);
        expect((await kept(page))!).toMatchObject({ tempo: 112 });
        await expect(told(page), 'there is nothing to tell: its key is in the file').toHaveCount(0);
    });
});
