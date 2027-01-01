// A board of cards saved as a file and brought into a piece: the part is the board as it is in the file
// (src/ensemble/read-board.ts, board-cards.ts).
//
// A file has a board's music only where a video was made of it, and it is that video's. So a board changed after its video
// came into a piece with the music it had before, and one saved before its video was refused as no board at all. Its cards
// are read now, as the page it was made on reads them. That page is the measure here: what is brought in from the file is
// what its own button, Use in Ensemble, sends of the same board.
//
// Done in a real browser on a built copy of the app. Nothing here is heard by a person, and no tablet or phone is used.
import type { Page, Route } from '@playwright/test';
import { SENT_KEY } from '../../src/teach/board-sent';
import { makePng } from './characterisation/upload-define-helpers';
import { captureDownload, hook, openFile, saveAll, type Downloaded } from './support/app';
import { setAudio } from './support/audio';
import { byHand, seconds } from './support/seconds';
import { fixtureText } from './migration/helpers';
import { expect, test } from './support/test';

type Kind = 'rhythm' | 'syllables' | 'pitch' | 'handsigns' | 'pitches';
/** Cards of each kind, with how long each is held where they are held. */
const CARDS: Readonly<Record<Kind, readonly (readonly [string, number?])[]>> = {
    rhythm: [['beet'], ['avocado'], ['shh'], ['cherry']],
    syllables: [['ta-a'], ['ta-di-mi'], ['ta'], ['ta-mi']],
    pitch: [['do', 2], ['sol', 1], ['do-high', 4]],
    handsigns: [['hand-re', 1], ['hand-fa', 3], ['hand-do-high', 2]],
    pitches: [['pitch-g4', 1], ['pitch-c5', 2], ['pitch-c4', 4]],
};
const KINDS = Object.keys(CARDS) as Kind[];

interface Music { kind: string; definition: { events: unknown[]; tempo: number } }
interface KeptPart { name: string; tonic?: number; sound: unknown; shown: unknown; music: Music; from: { set: string; title: string; digest: string; file?: string; on?: string } }

/**
 * Press Example for the piece these tests are run on. Where the page's hook can put that piece under the tile (it can
 * once the tile opens a song for a teacher), it is asked to first.
 */
async function pressExample(page: Page): Promise<void> {
    await page.evaluate(() => (window as any).__seesongTest.ensemble.fixture?.());
    await page.getByRole('button', { name: /^Example/ }).click();
}

/** The Create page of a kind of card, ready to be pressed. Its Ensemble button opens no tab here: what it sends waits on the device. */
async function create(page: Page, kind: Kind): Promise<void> {
    await page.addInitScript(() => { window.open = () => ({ focus: () => undefined }) as unknown as Window; });
    await page.goto(`/resource-creator-${kind}/`);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#resource-tray .tray-card').first()).toBeVisible();
}
const tiles = async (page: Page): Promise<string[]> => (await hook(page, 'getTilePictures')).flat().map((src) => src ?? '');
async function put(page: Page, cards: readonly (readonly [string, number?])[]): Promise<void> {
    for (const [id, beats] of cards) {
        const before = (await tiles(page)).length;
        if (beats !== undefined) await page.locator('#make-beats').selectOption(String(beats));
        await page.locator(`#resource-tray .tray-card[data-card="${id}"]`).click();
        await expect.poll(async () => (await tiles(page)).length, `${id} is on the board`).toBe(before + 1);
    }
}
/** Give the page a picture of the teacher's own. */
async function addPhoto(page: Page): Promise<void> {
    const before = (await tiles(page)).length;
    await page.locator('#make-own-picture-files').setInputFiles([{ name: 'photo.png', mimeType: 'image/png', buffer: makePng(300, 300, (x, y) => [x % 256, y % 256, 90]) }]);
    await expect.poll(async () => (await tiles(page)).length, 'the photo is on the board').toBe(before + 1);
}
async function makeVideo(page: Page): Promise<void> {
    await page.locator('#btn-make-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
}
async function backToBoard(page: Page): Promise<void> {
    await page.locator('#back-to-sync-from-result').click();
    await expect(page.locator('#define-symbols-view')).toBeVisible();
}
/** Take a card off the board, by its place on the first page. */
async function takeOff(page: Page, n: number): Promise<void> {
    const before = (await tiles(page)).length;
    const { x, y, width, height } = (await hook(page, 'getPages'))[0].tiles[n];
    const canvas = page.locator('#define-canvas'), box = (await canvas.boundingBox())!, scale = box.width / 794;
    await canvas.click({ position: { x: (x + width / 2) * scale, y: (y + height / 2) * scale } });
    await page.locator('#btn-delete-symbol').click();
    await expect.poll(async () => (await tiles(page)).length, 'it is off').toBe(before - 1);
}
/** Save. (Of a video whose board has been changed See Song asks first, as the button is pressed.) */
async function save(page: Page): Promise<Downloaded & { json: any }> {
    const file = await captureDownload(page, async () => {
        await page.locator('#btn-global-save').click();
        const anyway = page.getByRole('button', { name: 'Export Anyway' });
        if (await anyway.isVisible()) await anyway.click();
    });
    return { ...file, json: JSON.parse(file.buffer.toString('utf8')) };
}
/** What the board's own button sends to Ensemble. */
async function sent(page: Page): Promise<Music & { set: string }> {
    await page.evaluate((key) => localStorage.removeItem(key), SENT_KEY);
    await page.locator('#btn-make-ensemble').click();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) !== null, SENT_KEY), 'it is sent').toBe(true);
    const { resource } = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SENT_KEY);
    await page.evaluate((key) => localStorage.removeItem(key), SENT_KEY);
    return resource;
}

const heads = (page: Page) => page.locator('.ens-head');
const told = (page: Page) => page.locator('.ens-told:visible');
const parts = (page: Page): Promise<KeptPart[]> => page.evaluate(() => JSON.parse(localStorage.getItem('seesong.ensemble.piece') ?? '{"piece":{"parts":[]}}').piece.parts);
async function ensemble(page: Page): Promise<void> {
    await page.goto('/ensemble/');
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
}
const choose = (page: Page, ...files: readonly { name: string; buffer: Buffer }[]) => page.locator('#ens input[type=file][multiple]').setInputFiles(files.map(({ name, buffer }) => ({ name, mimeType: 'application/json', buffer })));
/** Bring a file into a new piece, and give the part that it became. */
async function bring(page: Page, file: { name: string; buffer: Buffer }): Promise<KeptPart> {
    await ensemble(page);
    await choose(page, file);
    await expect(heads(page)).toHaveCount(1);
    return (await parts(page))[0];
}
/** The card pictures a page asks for, by the names of their files, from now on. */
function asked(page: Page): string[] {
    const names: string[] = [];
    page.on('request', (request) => {
        const name = /\/([\w-]+)-[\w-]{8}\.jpg$/.exec(new URL(request.url()).pathname)?.[1];
        if (name !== undefined) names.push(name);
    });
    return names;
}
const jsonFile = (name: string, project: unknown) => ({ name, buffer: Buffer.from(JSON.stringify(project)) });

/** Save the board the page is on, take what its own button sends, and bring the file into a new piece: the two are the same music. Gives the part, and the file. */
async function broughtAsSent(page: Page, kind: Kind): Promise<{ part: KeptPart; file: Downloaded & { json: any }; want: Music }> {
    const file = await save(page), want = await sent(page), part = await bring(page, file);
    expect(part.music.definition, 'the file gives what the button sends').toEqual(want.definition);
    expect(part.from.set).toBe(kind);
    return { part, file, want };
}
const WHERE = 'A part is a board saved from Create in Rhythm, Pitch or Notation.';

test.describe('a saved board comes into a piece as it is in its file @ensemble-saved', () => {
    for (const kind of KINDS) {
        const keyed = kind === 'pitch' || kind === 'handsigns';
        test(`${kind}: saved before any video, it is what its own button sends${kind === 'pitch' ? ' @smoke' : ''}`, async ({ page }) => {
            await create(page, kind);
            await put(page, CARDS[kind]);
            const { file, want } = await broughtAsSent(page, kind);
            expect(file.name, 'a file with no name of its own: the part is called what it is').toBe('see-song_project.json');
            expect(file.json.resources, 'there is no music in the file').toBeUndefined();
            expect(want.definition.events).toHaveLength(CARDS[kind].length);
            // Which cards need a key, and that the file says none, is told; of the others there is nothing to say.
            if (keyed) await expect(told(page)).toHaveText(`"${kind === 'pitch' ? 'Bells' : 'Hand signs'}" was saved without its key: here it is in C.`);
            else await expect(told(page)).toHaveCount(0);
        });

        test(`${kind}: changed after its video, it is the board as it was changed, and not the video`, async ({ page }) => {
            await create(page, kind);
            await put(page, CARDS[kind]);
            await makeVideo(page);
            await backToBoard(page);
            await takeOff(page, 1);
            await put(page, [CARDS[kind][0], CARDS[kind][2]]);
            const { file, want } = await broughtAsSent(page, kind);
            expect(file.json.resources[0].definition.events, 'the music in the file is the video\'s').toHaveLength(CARDS[kind].length);
            expect(want.definition.events).toHaveLength(CARDS[kind].length + 1);
            await expect(told(page)).toHaveCount(0);
        });
    }

    test('not changed since its video, it is the video\'s music; and what was chosen under Audio goes with it, on a device where another key was chosen last too', async ({ page }) => {
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        await makeVideo(page);
        await setAudio(page, { tempo: 100, key: 62, sound: 'xylophone', countIn: 2 });
        await backToBoard(page);
        const same = await save(page);
        await put(page, [['mi', 3]]);
        const more = await save(page), want = await sent(page);
        await page.evaluate(() => localStorage.setItem('seesong.make.key', '65'));
        const part = await bring(page, same);
        expect(part.music.definition).toEqual(same.json.resources[0].definition);
        expect(part.music.definition).toMatchObject({ tempo: 100, tonic: 62, countIn: 2 });
        expect(part.sound).toMatchObject({ voice: 'xylophone' });
        await expect(told(page)).toHaveCount(0);
        // And the one with a card more, beside it.
        await choose(page, more);
        await expect(heads(page)).toHaveCount(2);
        const [, second] = await parts(page);
        expect(second.music.definition).toEqual(want.definition);
        expect(second.sound).toMatchObject({ voice: 'xylophone' });
    });

    test('a board that says no key is in the one last chosen on this device, as on its own page, and that is told', async ({ page }) => {
        await create(page, 'handsigns');
        await put(page, CARDS.handsigns);
        const file = await save(page);
        await page.evaluate(() => localStorage.setItem('seesong.make.key', '58'));
        const part = await bring(page, file);
        expect(part.music.definition).toMatchObject({ tonic: 58 });
        await expect(told(page)).toHaveText('"Hand signs" was saved without its key: here it is in B flat.');
    });

    test('saved with Save all, as one package, it is the same', async ({ page }) => {
        await create(page, 'syllables');
        await put(page, CARDS.syllables);
        const before = await saveAll(page), first = await sent(page);
        await makeVideo(page);
        await backToBoard(page);
        await takeOff(page, 0);
        const after = await saveAll(page), second = await sent(page);
        expect(second.definition.events).toHaveLength(first.definition.events.length - 1);
        await ensemble(page);
        await choose(page, before, after);
        await expect(heads(page)).toHaveCount(2);
        expect((await parts(page)).map((p) => p.music.definition)).toEqual([first.definition, second.definition]);
        expect((await parts(page)).map((p) => p.from.file)).toEqual([before.name, after.name]);
    });

    test('a photo among its cards is no part of the music, and that is told, as it is of a video', async ({ page }) => {
        await create(page, 'rhythm');
        await put(page, [['beet'], ['cherry']]);
        await addPhoto(page);
        await put(page, [['shh']]);
        const { file, want } = await broughtAsSent(page, 'rhythm');
        expect(want.definition.events).toHaveLength(3);
        await expect(told(page)).toHaveText(`"${file.name}" has a picture on it that is not played, so it is no part of its music: a part is the music, shown with its cards, and the picture is not in the piece.`);
    });

    test('a length that cannot be read is told and not guessed: cards whose lengths are in letters that are not the app\'s', async ({ page }) => {
        const LETTERS = /\/andika-latin-700-normal[^/]*\.woff2/;
        await create(page, 'pitch');
        await put(page, [['do', 2], ['sol', 3], ['mi', 4]]);
        const ours = await save(page), pictures = await tiles(page);
        await page.route(LETTERS, (route) => route.abort());
        await create(page, 'pitch');
        await put(page, [['do', 2], ['sol', 3], ['mi', 4]]);
        const theirs = await tiles(page);
        await page.unroute(LETTERS);
        /** The board with some of its cards as they are where the app's letters are kept out. */
        const withTheirs = (...which: number[]) => jsonFile('My bells.json', JSON.parse(which.reduce((text, i) => text.replace(pictures[i], theirs[i]), JSON.stringify(ours.json))));
        const KEY = '"My bells" was saved without its key: here it is in C.';
        const one = await bring(page, withTheirs(1));
        expect(one.music.definition.events).toMatchObject([{ degree: 1, beats: 2 }, { degree: 3, beats: 4 }]);
        await expect(told(page)).toHaveText(`How long a card on "My bells.json" is held could not be read, so it is not in the part. ${KEY}`);
        await page.getByRole('button', { name: 'New piece' }).click();
        await choose(page, withTheirs(0, 2));
        await expect(told(page)).toHaveText(`How long 2 of the cards on "My bells.json" are held could not be read, so they are not in the part. ${KEY}`);
        await choose(page, withTheirs(0, 1, 2));
        await expect(told(page)).toHaveText('"My bells.json" was not added. How long its cards are held could not be read.');
        await expect(heads(page)).toHaveCount(1);
    });

    test('saved while its video was being made, it is its board all the same, as the page opens such a file: one changed since an earlier video, and one that has had none', async ({ page }) => {
        await create(page, 'rhythm');
        await put(page, CARDS.rhythm);
        const unmade = await save(page);
        await makeVideo(page);
        await backToBoard(page);
        await put(page, [['pineapple'], ['beet'], ['shh']]);
        const changed = await save(page), want = await sent(page);
        expect([unmade.json.currentView, changed.json.currentView], 'a file says which view it was saved on').toEqual(['define-symbols-view', 'define-symbols-view']);
        // (That view stands for a moment only, while "Making your video..." does: it is written into the files here.)
        const part = await bring(page, jsonFile('Changed.json', { ...changed.json, currentView: 'loading-view' }));
        expect(part.music.definition, 'what its own button sends').toEqual(want.definition);
        expect(part.music.definition.events, 'and not the four of its video').toHaveLength(7);
        await expect(told(page)).toHaveCount(0);
        await choose(page, jsonFile('Unmade.json', { ...unmade.json, currentView: 'loading-view' }));
        await expect(heads(page)).toHaveCount(2);
        expect((await parts(page))[1].music.definition.events).toHaveLength(4);
        await expect(told(page)).toHaveCount(0);
    });

    test('a board that holds another page\'s cards now is those cards, as that page\'s own button sends them: every card of its video taken off; and one card of its own lying before the others', async ({ page }) => {
        // Bells with their video, opened on the Hand signs page: the bells taken off, and hand signs put on.
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        await makeVideo(page);
        await backToBoard(page);
        const bells = await save(page);
        await create(page, 'handsigns');
        await openFile(page, { name: bells.name, mimeType: 'application/json', buffer: bells.buffer });
        await expect.poll(async () => (await tiles(page)).length, 'the bells are on its board').toBe(CARDS.pitch.length);
        for (let i = CARDS.pitch.length - 1; i >= 0; i--) await takeOff(page, i);
        await put(page, CARDS.handsigns);
        const hands = await save(page), wantHands = await sent(page);
        expect(hands.json.resources[0].set, 'the music in the file is still the bells\'').toBe('pitch');
        expect(wantHands.set).toBe('handsigns');
        const part = await bring(page, hands);
        expect(part.music.definition).toEqual(wantHands.definition);
        expect(part.from.set).toBe('handsigns');
        // Its key is its page's first choice, as on that page: the file says one for the bells only.
        await expect(told(page)).toHaveText(`"${part.name}" was saved without its key: here it is in C.`);

        // One fruit card, and then four syllables on the Syllables page: the kind is the one most of the cards are of, and
        // not that of the card that lies first.
        await create(page, 'rhythm');
        await put(page, [['beet']]);
        const fruit = await save(page);
        await create(page, 'syllables');
        await openFile(page, { name: fruit.name, mimeType: 'application/json', buffer: fruit.buffer });
        await expect.poll(async () => (await tiles(page)).length, 'the fruit card is on its board').toBe(1);
        await put(page, CARDS.syllables);
        const mixed = await save(page), wantMixed = await sent(page);
        expect(wantMixed.set).toBe('syllables');
        await ensemble(page);
        await page.getByRole('button', { name: 'New piece' }).click();
        await choose(page, mixed);
        await expect(heads(page)).toHaveCount(1);
        const [second] = await parts(page);
        expect(second.from.set).toBe('syllables');
        expect(second.music.definition).toEqual(wantMixed.definition);
        expect(second.music.definition.events).toHaveLength(CARDS.syllables.length);
        await expect(told(page)).toHaveText(`"${mixed.name}" has a picture on it that is not played, so it is no part of its music: a part is the music, shown with its cards, and the picture is not in the piece.`);
    });

    test('a key or a sound that this version does not have is not changed for another with nothing said', async ({ page }) => {
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        await makeVideo(page);
        await backToBoard(page);
        await put(page, [['mi', 1]]);
        const bells = (await save(page)).json;
        await create(page, 'rhythm');
        await put(page, CARDS.rhythm);
        await makeVideo(page);
        await backToBoard(page);
        await put(page, [['beet']]);
        const fruit = (await save(page)).json;
        // (No version of the app has written such a file: one from a later version, or changed by hand, is one.)
        bells.resources[0].definition.tonic = 67;
        bells.resources[0].sound.sound = 'gong';
        fruit.resources[0].sound.instrument = 'gong';
        await page.evaluate(() => localStorage.setItem('seesong.make.key', '65'));
        const part = await bring(page, jsonFile('Later bells.json', bells));
        expect(part.music.definition).toMatchObject({ tonic: 65 });
        expect(part.sound).toMatchObject({ voice: 'bell' });
        await expect(told(page)).toHaveText('"Later bells.json" was saved in a key this version does not have: here it is in F. "Later bells.json" was saved with a sound this version does not have: here its sound is Bell.');
        await choose(page, jsonFile('Later fruit.json', fruit));
        await expect(heads(page)).toHaveCount(2);
        expect((await parts(page))[1].sound).toMatchObject({ voice: 'clap' });
        await expect(told(page)).toHaveText('"Later fruit.json" was saved with a sound this version does not have: here its sound is Clap.');
        // As the file says it, where this version can: nothing is told.
        bells.resources[0].definition.tonic = 62;
        bells.resources[0].sound.sound = 'xylophone';
        await choose(page, jsonFile('Bells.json', bells));
        await expect(heads(page)).toHaveCount(3);
        expect((await parts(page))[2]).toMatchObject({ music: { definition: { tonic: 62 } }, sound: { voice: 'xylophone' } });
        await expect(told(page)).toHaveCount(0);
    });

    test('a card whose picture says nothing is the one the board\'s video plays there, as on its own page: a photo put in its place in See Song, beside a card put on since', async ({ page }) => {
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        await makeVideo(page);
        await backToBoard(page);
        await put(page, [['mi', 4]]);
        const { json } = await save(page), want = await sent(page), photo = `data:image/png;base64,${makePng(300, 200, (x, y) => [x % 256, y % 256, 128]).toString('base64')}`;
        json.pages[0].symbols[1].customImageBase64 = photo;
        const part = await bring(page, jsonFile('My bells.json', json));
        expect(part.music.definition).toEqual(want.definition);
        await expect(told(page)).toHaveCount(0);
        // One put on since is played by no video, and nothing says what it was: it is a picture that is not played.
        const last = json.pages[0].symbols.length - 1;
        json.pages[0].symbols[last].customImageBase64 = photo;
        await choose(page, jsonFile('My bells.json', json));
        await expect(heads(page)).toHaveCount(2);
        expect((await parts(page))[1].music.definition).toEqual(json.resources[0].definition);
        await expect(told(page)).toHaveText(/^"My bells\.json" has a picture on it that is not played/);
    });
});

test.describe('the cards are fetched to know a board\'s pictures by @ensemble-saved', () => {
    /** The cards of each kind by the names of their files, and the kind whose frame is of the same colour. */
    const files: Readonly<Record<Kind, RegExp>> = {
        rhythm: /^(beet|cherry|pineapple|avocado|shh)(-bare)?$/, syllables: /^ta(-|$)/, pitch: /^(do|re|mi|fa|sol|la|ti|do-high)$/, handsigns: /^hand-/, pitches: /^pitch-/,
    };
    const kindOf = (name: string) => KINDS.find((kind) => files[kind].test(name)) ?? name;

    for (const [kind, others] of [['pitches', []], ['syllables', ['rhythm']], ['handsigns', ['pitch']]] as const) {
        test(`${kind}: only its own cards, where the file says which they are; and otherwise ${others.length > 0 ? `those of ${others[0]} first, whose frame is the same colour` : 'its own too, by the colour of their frame'}`, async ({ page }) => {
            await create(page, kind);
            await put(page, CARDS[kind].slice(0, 2));
            const before = await save(page);
            await makeVideo(page);
            await backToBoard(page);
            const after = await save(page);
            for (const [i, [file, fetched]] of ([[before, [...others, kind]], [after, [kind]]] as const).entries()) {
                await ensemble(page);
                const names = asked(page);
                await choose(page, file);
                await expect(heads(page)).toHaveCount(i + 1);
                expect([...new Set(names.map(kindOf))].sort(), file === before ? 'saved before its video' : 'saved after it').toEqual([...fetched].sort());
            }
        });
    }

    test('cards whose lengths cannot be read are their kind\'s cards all the same: no other kind\'s are fetched to put them beside', async ({ page }) => {
        const LETTERS = /\/andika-latin-700-normal[^/]*\.woff2/;
        await create(page, 'pitch');
        await put(page, [['do', 2], ['sol', 3]]);
        const ours = await save(page), pictures = await tiles(page);
        await page.route(LETTERS, (route) => route.abort());
        await create(page, 'pitch');
        await put(page, [['do', 2], ['sol', 3]]);
        const theirs = await tiles(page);
        await page.unroute(LETTERS);
        const file = jsonFile('My bells.json', JSON.parse(pictures.reduce((text, src, i) => text.replace(src, theirs[i]), JSON.stringify(ours.json))));
        await ensemble(page);
        const names = asked(page);
        await choose(page, file);
        await expect(told(page)).toHaveText('"My bells.json" was not added. How long its cards are held could not be read.');
        expect([...new Set(names.map(kindOf))], 'the kinds whose cards were asked for').toEqual(['pitch']);
    });

    test('where they cannot be fetched nothing is added in their place, and why is told; once they can be, the same file is added', async ({ page }) => {
        await create(page, 'syllables');
        await put(page, CARDS.syllables);
        await makeVideo(page);
        await backToBoard(page);
        await takeOff(page, 2);
        const file = await save(page), want = await sent(page), SYLLABLES = /\/ta(-[a-z]+)*-[\w-]{8}\.jpg$/;
        await ensemble(page);
        await page.route(SYLLABLES, (route) => route.abort());
        await choose(page, file);
        await expect(told(page)).toHaveText(`"${file.name}" was not added. Its cards could not be checked. Check the connection and add it again.`);
        await expect(heads(page)).toHaveCount(0);
        await page.unroute(SYLLABLES);
        await choose(page, file);
        await expect(heads(page)).toHaveCount(1);
        expect((await parts(page))[0].music.definition).toEqual(want.definition);
        await expect(told(page)).toHaveCount(0);
    });

    test('while they are on their way that is told, and the page can be used; it is gone once the board is in', async ({ page }) => {
        await create(page, 'pitches');
        await put(page, CARDS.pitches);
        const file = await save(page);
        await ensemble(page);
        let letGo = () => {};
        const held = new Promise<void>((resolve) => { letGo = resolve; });
        await page.route(/\/pitch-c5-[\w-]{8}\.jpg$/, async (route) => { await held; await route.continue(); });
        await choose(page, file);
        await expect(told(page)).toHaveText('Reading the board...');
        await expect(heads(page)).toHaveCount(0);
        await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        letGo();
        await expect(heads(page)).toHaveCount(5);
        await expect(told(page)).toHaveCount(0);
        // Its cards are there now, and the next is read in a moment: nothing is said of it, then or after.
        await choose(page, file);
        await expect(heads(page)).toHaveCount(6);
        await page.waitForTimeout(1000);
        await expect(told(page)).toHaveCount(0);
    });

    test('the letters the lengths are read by are waited for: a board of held cards chosen before they have come', async ({ page }) => {
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        const file = await save(page), want = await sent(page);
        let letGo = () => {};
        const held = new Promise<void>((resolve) => { letGo = resolve; });
        await page.route(/\/andika-latin-700-normal[^/]*\.woff2/, async (route) => { await held; await route.continue(); });
        await page.goto('/ensemble/', { waitUntil: 'commit' });
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        const names = asked(page);
        await choose(page, file);
        await expect.poll(() => names.filter((name) => kindOf(name) === 'pitch').length, 'the cards are asked for meanwhile').toBe(8);
        await page.waitForTimeout(500);
        await expect(told(page), 'the cards are here, and the letters are waited for').toHaveText('Reading the board...');
        await expect(heads(page)).toHaveCount(0);
        letGo();
        await expect(heads(page)).toHaveCount(1);
        expect((await parts(page))[0].music.definition).toEqual(want.definition);
    });

    test('where the letters do not come, a board of held cards is not taken with its long notes left out: it is refused, with what to do, and once they come the same file is added', async ({ page }) => {
        const LETTERS = /\/andika-latin-700-normal[^/]*\.woff2/;
        await create(page, 'pitch');
        await put(page, CARDS.pitch);
        const file = await save(page), want = await sent(page);
        await page.route(LETTERS, (route) => route.abort());
        await ensemble(page);
        await choose(page, file);
        await expect(told(page)).toHaveText(`"${file.name}" was not added. How long its cards are held could not be read. Check the connection and add it again.`);
        await expect(heads(page)).toHaveCount(0);
        await page.unroute(LETTERS);
        await ensemble(page);
        await choose(page, file);
        await expect(heads(page)).toHaveCount(1);
        expect((await parts(page))[0].music.definition).toEqual(want.definition);
    });

    test('letters that neither come nor fail are given up once, for every board that waits for them, and not after as long again for each', async ({ page }) => {
        const files: Downloaded[] = [];
        for (const kind of ['pitch', 'handsigns', 'pitches'] as const) {
            await create(page, kind);
            await put(page, CARDS[kind]);
            files.push(await save(page));
        }
        await byHand(page);
        const waiting: Route[] = [];
        await page.route(/\/andika-latin-700-normal[^/]*\.woff2/, (route) => { waiting.push(route); });
        await page.goto('/ensemble/', { waitUntil: 'commit' });
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        const names = asked(page);
        await choose(page, ...files);
        await expect.poll(() => names.length, 'the first board\'s cards are asked for').toBeGreaterThan(0);
        await seconds(page, 14);
        await expect(told(page)).toHaveText('Reading the boards...');
        await seconds(page, 1);
        await expect(told(page)).toHaveText(files.map(({ name }) => `"${name}" was not added. How long its cards are held could not be read. Check the connection and add it again.`).join(' '));
        await expect(heads(page)).toHaveCount(0);
        // Chosen again at once, a board is refused at once: the letters are not waited for again in the five seconds after.
        await choose(page, files[0]);
        await expect(told(page)).toHaveText(`"${files[0].name}" was not added. How long its cards are held could not be read. Check the connection and add it again.`);
        // After them they are waited for again, and this time they come: the same files are added.
        await seconds(page, 5);
        await choose(page, ...files);
        await expect(told(page), 'what was told stays, and the line comes after it').toHaveText(/was not added\. .+ Reading the boards\.\.\.$/);
        for (const route of waiting) await route.continue();
        await expect(heads(page)).toHaveCount(3);
    });

    test('on a line that has gone quiet they are given up once, and not for each kind of card and each board after another; and once it is back they are asked for again', async ({ page }) => {
        const files: Downloaded[] = [];
        for (const kind of ['handsigns', 'pitches'] as const) {
            await create(page, kind);
            await put(page, CARDS[kind]);
            files.push(await save(page));
        }
        await byHand(page);
        await ensemble(page);
        const CARD = /\.jpg$/, names = asked(page);
        await page.route(CARD, () => { /* never answered */ });
        await choose(page, ...files);
        await expect.poll(() => names.length).toBe(8);
        await seconds(page, 14);
        await expect(told(page)).toHaveText('Reading the boards...');
        await seconds(page, 1);
        await expect(told(page)).toHaveText(files.map(({ name }) => `"${name}" was not added. Its cards could not be checked. Check the connection and add it again.`).join(' '));
        expect([names.length, ...new Set(names.map(kindOf))], 'only the first kind\'s were asked for').toEqual([8, 'pitch']);
        await page.unroute(CARD);
        await seconds(page, 5);
        await choose(page, ...files);
        await expect(heads(page)).toHaveCount(2);
    });
});

test.describe('a file that has no board of cards on show is refused, and no card is fetched to find out @ensemble-saved', () => {
    async function refused(page: Page, file: { name: string; buffer: Buffer }, why: string): Promise<void> {
        await ensemble(page);
        const names = asked(page);
        await choose(page, file);
        await expect(told(page)).toHaveText(why);
        await expect(heads(page)).toHaveCount(0);
        expect(names, 'no card is fetched').toEqual([]);
    }

    test('a song\'s project; a board of photos; and a board that has only a photo left on it since its video', async ({ page }) => {
        await refused(page, { name: 'song.json', buffer: Buffer.from(fixtureText('f01-base')) }, `"song.json" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}`);
        await create(page, 'rhythm');
        await addPhoto(page);
        const photos = await save(page);
        await refused(page, photos, `"${photos.name}" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}`);
        await create(page, 'rhythm');
        await put(page, [['beet']]);
        await makeVideo(page);
        await backToBoard(page);
        await takeOff(page, 0);
        await addPhoto(page);
        const left = await save(page);
        await refused(page, left, `"${left.name}" has no cards on it, so it has no music to bring in.`);
        // And one with nothing left on it at all.
        left.json.pages[0].symbols = [];
        left.json.pages[0].sequence = [];
        left.json.globalSequence = [];
        left.json.timings = [];
        await refused(page, jsonFile('Emptied.json', left.json), '"Emptied.json" has no cards on it, so it has no music to bring in.');
    });

    test('a JSON file of something else says so once', async ({ page }) => {
        await refused(page, { name: 'Register.json', buffer: Buffer.from('{"class": "3B", "names": ["Ada", "Ben"]}') }, `"Register.json" is not a See Song project. ${WHERE}`);
    });

    test('a video that does not have its music in the file: its cards may be played in another order than they lie in', async ({ page }) => {
        await create(page, 'syllables');
        await put(page, CARDS.syllables);
        await makeVideo(page);
        const { json } = await save(page);
        delete json.resources;
        await refused(page, jsonFile('video.json', json), `"video.json" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}`);
    });
});

// A board of cards is known by its cards' pictures, which on a slow line take seconds to come, and the page can be used all
// that while. One rule holds for whatever is pressed meanwhile (src/ensemble/page.ts, "Boards that have been given to the
// page"). Here a card's picture is held back, so that its board is being read for as long as the test says.
test.describe('boards that are still being read @ensemble-saved', () => {
    const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
    const fresh = (page: Page) => page.getByRole('button', { name: /^New piece/ });
    const head = (page: Page, name: string) => heads(page).getByRole('button', { name: new RegExp(`^${name}: `) });
    const names = (page: Page) => page.locator('.ens-head-name').allTextContents();
    const NOTE = /\/pitch-[\w-]+\.jpg$/, HAND = /\/hand-[\w-]+\.jpg$/;
    const READING = 'Reading the board...', NO_KEY = '"hands" was saved without its key: here it is in C.';

    /**
     * The example piece on the page, and two boards saved before their videos: one of written pitches, of which there is
     * nothing to tell, and one of hand signs, whose file does not say its key.
     */
    async function boards(page: Page): Promise<{ notes: { name: string; buffer: Buffer }; hands: { name: string; buffer: Buffer } }> {
        const made: { name: string; buffer: Buffer }[] = [];
        for (const [kind, name] of [['pitches', 'notes.json'], ['handsigns', 'hands.json']] as const) {
            await create(page, kind);
            await put(page, CARDS[kind]);
            made.push({ name, buffer: (await save(page)).buffer });
        }
        await ensemble(page);
        await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        return { notes: made[0], hands: made[1] };
    }
    /** Hold back the pictures of a kind of card: a board of them is being read until they are let go. */
    async function hold(page: Page, cards: RegExp): Promise<() => void> {
        let letGo = () => {};
        const held = new Promise<void>((resolve) => { letGo = resolve; });
        await page.route(cards, async (route) => { await held; await route.continue(); });
        return letGo;
    }
    /** Every set of boards given has been read, or let go of. */
    const read = (page: Page) => page.evaluate(() => (window as any).__seesongTest.ensemble.brought());

    test('boards given while others are being read are read with them, and the line that says so stays for as long as it is so, whatever else is pressed', async ({ page }) => {
        const { notes, hands } = await boards(page);
        const letGo = await hold(page, HAND);
        await choose(page, hands);
        await expect(told(page)).toHaveText(READING);
        await choose(page, notes);
        await expect(told(page)).toHaveText('Reading the boards...');
        // A part's settings opened, and what another press tells, do not take the line away.
        await head(page, 'Bells').click();
        await expect(told(page)).toHaveText('Reading the boards...');
        await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
        await expect(told(page)).toHaveText(/^"Bells" is now in G here .+ Undo puts it back\. Reading the boards\.\.\.$/);
        letGo();
        await expect(heads(page)).toHaveCount(6);
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit', 'hands', 'notes']);
    });

    test('what there is to tell of each board is told once, when they are all in, after what was told meanwhile: the next board does not take it away', async ({ page }) => {
        const { notes, hands } = await boards(page);
        const letGo = await hold(page, HAND);
        await choose(page, hands);
        await expect(told(page)).toHaveText(READING);
        await page.getByRole('button', { name: 'Try "Bells" in G' }).click();
        const tried = (await told(page).textContent())!.replace(/ Reading the boards?\.\.\.$/, '');
        expect(tried).toMatch(/^"Bells" is now in G here .+ Undo puts it back\.$/);
        // A second board, of which there is nothing to tell, is ready the moment the first one is.
        await choose(page, notes);
        letGo();
        await expect(heads(page)).toHaveCount(6);
        await read(page);
        await expect(told(page)).toHaveText(`${tried} ${NO_KEY}`);
        await page.waitForTimeout(300);
        await expect(told(page), 'and it stays').toHaveText(`${tried} ${NO_KEY}`);
    });

    test('the first board of a piece: Undo is there while it is being read, lets go of it, and is gone again', async ({ page }) => {
        await create(page, 'pitches');
        await put(page, CARDS.pitches);
        const notes = { name: 'notes.json', buffer: (await save(page)).buffer };
        await ensemble(page);
        await expect(undo(page)).toBeHidden();
        const letGo = await hold(page, NOTE);
        await choose(page, notes);
        await expect(told(page)).toHaveText(READING);
        await expect(undo(page)).toBeVisible();
        await expect(undo(page)).not.toHaveAttribute('aria-disabled', 'true');
        await undo(page).focus();
        await page.keyboard.press('Enter');
        await expect(told(page)).toHaveText('"notes.json" is not added.');
        // With nothing to take back or do again, Undo goes from the page as it came, and the focus to what adds a board.
        await expect(undo(page)).toBeHidden();
        await expect(page.getByRole('button', { name: /^Add a board/ })).toBeFocused();
        letGo();
        await read(page);
        await page.waitForTimeout(500);
        await expect(heads(page), 'and the board does not come in after all').toHaveCount(0);
    });

    test('a saved piece given to an empty page is read once: read, it is open, with nothing more to wait for; and let go of by Undo before that, it does not open after all', async ({ page }) => {
        await ensemble(page);
        await pressExample(page);
        await expect(heads(page)).toHaveCount(4);
        const { name, buffer } = await captureDownload(page, () => page.getByRole('button', { name: 'Save the piece as a file' }).click());
        await fresh(page).click();
        await expect(heads(page)).toHaveCount(0);
        // Each time a file is read, that waits here until it is let go.
        await page.evaluate(() => {
            const read = File.prototype.text, reads: (() => void)[] = (window as any).reads = [];
            File.prototype.text = function text() { return new Promise((give) => { reads.push(() => { give(read.call(this)); }); }); };
        });
        const reads = () => page.evaluate(() => (window as any).reads.length);
        const letGo = () => page.evaluate(() => { (window as any).reads.shift()(); });
        await choose(page, { name, buffer });
        await expect.poll(reads).toBe(1);
        await letGo();
        await expect(heads(page), 'read once, and open').toHaveCount(4);
        expect(await reads(), 'and not read again').toBe(0);

        await fresh(page).click();
        await expect(heads(page)).toHaveCount(0);
        await choose(page, { name, buffer });
        await expect(told(page)).toContainText(READING);
        await undo(page).click();
        await expect(told(page)).toContainText(`"${name}" is not added.`);
        await letGo();
        await read(page);
        await page.waitForTimeout(500);
        await expect(heads(page), 'and it does not open after all').toHaveCount(0);
    });

    test('Undo, pressed while a board is being read, lets go of that board and takes back nothing else', async ({ page }) => {
        const { notes } = await boards(page);
        const before = await parts(page);
        const letGo = await hold(page, NOTE);
        await choose(page, notes);
        await expect(told(page)).toHaveText(READING);
        await undo(page).click();
        await expect(told(page)).toHaveText('"notes.json" is not added.');
        expect(await parts(page), 'the piece is as it was').toEqual(before);
        await expect(heads(page)).toHaveCount(4);
        letGo();
        await read(page);
        await page.waitForTimeout(500);
        await expect(heads(page), 'and the board does not come in after all').toHaveCount(4);
        // Given again, it is added; and Undo is then the step that takes it out.
        await choose(page, notes);
        await expect(heads(page)).toHaveCount(5);
        await undo(page).click();
        await expect(heads(page)).toHaveCount(4);
    });

    test('a board goes into the piece it was given to: after New it is not the first part of the new piece, and that is told; after New and Undo it is in the piece that is back', async ({ page }) => {
        const { notes, hands } = await boards(page);
        let letGo = await hold(page, NOTE);
        await choose(page, notes);
        await expect(told(page)).toHaveText(READING);
        await fresh(page).click();
        const away = (await told(page).textContent())!;
        expect(away).toMatch(/^"Example piece" is put away\./);
        letGo();
        await expect(told(page)).toHaveText(`${away} "notes.json" was not added: the piece it was for is put away.`);
        await expect(heads(page)).toHaveCount(0);
        expect(await parts(page), 'the new piece has no part').toEqual([]);

        // The piece brought back while its board is still being read has it.
        await undo(page).click();
        await expect(heads(page)).toHaveCount(4);
        letGo = await hold(page, HAND);
        await choose(page, hands);
        await expect(told(page)).toHaveText(READING);
        await fresh(page).click();
        await undo(page).click();
        await expect(heads(page)).toHaveCount(4);
        await expect(told(page)).toHaveText(READING);
        letGo();
        await expect(heads(page)).toHaveCount(5);
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit', 'hands']);
        await expect(told(page)).toHaveText(NO_KEY);
    });

    test('the page is not left with a board on its way in: Edit says to wait, and the way back and the browser ask', async ({ page }) => {
        const { notes } = await boards(page);
        const letGo = await hold(page, NOTE);
        await choose(page, notes);
        await expect(told(page)).toHaveText(READING);
        await head(page, 'Bells').click();
        const edit = page.locator('.ens-inspector [data-key^="edit:"]');
        await edit.click();
        await expect(told(page).filter({ hasText: 'Edit' })).toHaveText('A board is still being read. Press Edit again in a moment.');
        expect(new URL(page.url()).pathname).toBe('/ensemble/');
        expect(await page.evaluate(() => sessionStorage.getItem('seesong.make.part')), 'no part waits in the tab').toBeNull();

        const LOST = '"notes.json" is still being read, and is not in the piece yet. It is not added if you leave now.';
        const back = page.getByRole('link', { name: 'Back to the start menu' });
        await back.click();
        const ask = page.getByRole('dialog', { name: 'Leave this piece?' });
        await expect(ask).toContainText(LOST);
        await ask.getByRole('button', { name: 'Stay here' }).click();
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss(); });
        await page.evaluate(() => { location.reload(); });
        await expect.poll(() => asked).toEqual(['beforeunload']);

        // Once it is in, nothing is asked, and Edit goes.
        letGo();
        await expect(heads(page)).toHaveCount(5);
        await back.click();
        await page.waitForURL((url) => url.pathname === '/');
        await page.goBack();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(page)).toHaveCount(5);
        await head(page, 'Bells').click();
        await edit.click();
        await page.waitForURL((url) => url.pathname === '/resource-creator-pitch/');
        expect(asked, 'the browser asked once, while the board was being read').toEqual(['beforeunload']);
    });

    test('a tab that is behind is not loaded again with a board on its way in: what was given to it would be gone', async ({ page }) => {
        const { notes } = await boards(page);
        const letGo = await hold(page, NOTE);
        await choose(page, notes);
        await expect(told(page)).toHaveText(READING);
        // Another tab goes on with the piece meanwhile, and this one is come back to.
        await page.evaluate(() => {
            const kept = JSON.parse(localStorage.getItem('seesong.ensemble.piece')!);
            kept.piece.tempo = 96;
            localStorage.setItem('seesong.ensemble.piece', JSON.stringify(kept, null, 2));
            (window as any).same = true;
            document.dispatchEvent(new Event('visibilitychange'));
            window.dispatchEvent(new Event('focus'));
        });
        await page.waitForTimeout(900);
        expect(await page.evaluate(() => (window as any).same), 'the same page still').toBe(true);
        await expect(told(page)).toContainText(READING);
        letGo();
        await expect(heads(page)).toHaveCount(5);
    });

    test('the line does not come while a button is held down: the press does what it is for', async ({ page }) => {
        const { notes } = await boards(page);
        const letGo = await hold(page, NOTE);
        const box = (await page.locator('.ens-play').boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await choose(page, notes);
        await page.mouse.down();
        await page.waitForTimeout(1200);
        await expect(told(page), 'not while the button is down').toHaveCount(0);
        await page.mouse.up();
        await expect.poll(() => page.evaluate(() => (window as any).__seesongTest.ensemble.playing().playing), 'the press was a press of Play').toBe(true);
        await expect(told(page)).toHaveText(READING);
        letGo();
        await expect(heads(page)).toHaveCount(5);
        await expect(told(page)).toHaveCount(0);
    });

    test('boards saved without their key are told of together, by the names of their parts', async ({ page }) => {
        const files: { name: string; buffer: Buffer }[] = [];
        for (const [kind, name] of [['pitch', 'bells.json'], ['handsigns', 'hands.json']] as const) {
            await create(page, kind);
            await put(page, CARDS[kind]);
            files.push({ name, buffer: (await save(page)).buffer });
        }
        await ensemble(page);
        await choose(page, ...files);
        await expect(heads(page)).toHaveCount(2);
        await expect(told(page)).toHaveText('"bells" and "hands" were saved without their key: here they are in C.');
    });
});
