// Reading a board a teacher saved, to bring its music into a piece (src/ensemble/read-board.ts): a JSON file as Save
// writes it or a package as Save all does, read with the project's own readers; whether it is asked of the video in it or
// of the cards on its board; and every file that is not a board refused in words that say what would work. The file is read
// and never written. (The cards themselves are read off their pictures, which takes a page: test/e2e/ensemble-saved.spec.ts.)
import { describe, expect, it } from 'vitest';
import type { CardsRead } from '../../src/ensemble/board-cards';
import { BOARD_FILE_MOST, readBoard, type ChosenFile } from '../../src/ensemble/read-board';
import { migrate, writePackage } from '../../src/project';
import { addPart } from '../../src/teach/arrangement-edit';
import { compileBoard } from '../../src/teach/compile-board';
import { RELEASE_TUNE, cardBoard, staveBoard } from '../e2e/support/boards';

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
const fileOf = (name: string, bytes: Uint8Array): ChosenFile => ({ name, arrayBuffer: () => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) });
const textFile = (name: string, text: string): ChosenFile => fileOf(name, bytesOf(text));
const WHERE = 'A part is a board saved from Create in Rhythm, Pitch or Notation.';

const DRUM = cardBoard('Year 3 claves.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'drum' });
const TUNE = staveBoard('My Notation board.json', RELEASE_TUNE);

describe('a saved board gives its music', () => {
    it('a board of cards saved as a JSON file: the music its project keeps, and the file\'s name', async () => {
        const read = await readBoard(textFile(DRUM.name, DRUM.text));
        expect(read).toEqual({ ok: true, resource: DRUM.music, file: 'Year 3 claves.json', pictures: 0, unread: 0 });
    });

    it('a tune written on the stave: its music with how its notes are shown', async () => {
        const read = await readBoard(textFile(TUNE.name, TUNE.text));
        expect(read).toEqual({ ok: true, resource: TUNE.music, file: 'My Notation board.json', pictures: 0, unread: 0 });
        expect(read.ok && read.resource.stave).toEqual({ colours: false, names: true });
    });

    it('a package, as Save all writes it: the same music as the JSON file inside it', async () => {
        const pkg = await writePackage({ project: bytesOf(DRUM.text), assets: [], extras: [] }, { created: '2026-12-28T00:00:00.000Z' });
        const read = await readBoard(fileOf('Year 3 claves.seesong', pkg));
        expect(read).toEqual({ ok: true, resource: DRUM.music, file: 'Year 3 claves.seesong', pictures: 0, unread: 0 });
    });

    it('pictures of a teacher\'s own on the board are counted: they are no part of its music, and whoever brings it in is told', async () => {
        // The board as its compiler makes it, with two tiles that are not cards among its three cards.
        const picture = (x: number) => ({ x, y: 400, width: 150, height: 150, picture: 'data:image/jpeg;base64,/9j/4AAQown' });
        const cards = (['ta', 'ta-di', 'ta-a'] as const).map((card, i) => ({ x: i * 180, y: 0, width: 150, height: 150, picture: `data:image/jpeg;base64,/9j/4AAQ${card}`, card }));
        const made = compileBoard({ title: 'My Syllable board', area: 'rhythm', set: 'syllables', pages: [{ width: 794, height: 1123, tiles: [cards[0], picture(0), cards[1], cards[2], picture(200)] }], tempo: 60, instrument: 'drum' });
        const read = await readBoard(textFile('With pictures.json', JSON.stringify(made.project)));
        expect(read).toMatchObject({ ok: true, file: 'With pictures.json', pictures: 2 });
        // Its music is the three cards', as without the pictures.
        expect(read.ok === true && read.resource.definition).toEqual(DRUM.music.definition);
    });

    it('what is read becomes a part, named from its file', async () => {
        const read = await readBoard(textFile(DRUM.name, DRUM.text));
        if (read.ok === false) throw new Error(read.why);
        const edit = addPart(null, read.resource, { file: read.file });
        expect(edit.ok && edit.arr.parts[0]).toMatchObject({ name: 'Year 3 claves', from: { file: 'Year 3 claves.json', set: 'syllables' } });
    });

    it('the file is only read: its bytes are as they were', async () => {
        const bytes = bytesOf(DRUM.text), before = bytes.slice();
        await readBoard(fileOf(DRUM.name, bytes));
        expect(bytes).toEqual(before);
    });
});

describe('what is asked for its music is what is on show in the file: the cards on the board, or the video made of it', () => {
    type Project = { currentView?: string; mode?: string; resources?: { set: string; definition: { events: { beats: number }[] } }[] };
    const BELLS = cardBoard('bells.json', 'pitch', [['do', 1], ['sol', 2]]);
    const READ: CardsRead = { ok: true, resource: BELLS.music, pictures: 2, unread: 1, keyHere: 62 };
    /** Read a file with something in the place of what reads the cards: what that was asked, and what came of it. */
    async function readWith(text: string, change: (project: Project) => void, answer: CardsRead = READ) {
        const project = JSON.parse(text) as Project, asked: unknown[] = [];
        change(project);
        const read = await readBoard(textFile('board.json', JSON.stringify(project)), async (model, of) => { asked.push([model.pages.flatMap((p) => p.tiles).length, of && [of.set.id, of.music]]); return answer; });
        return { read, asked };
    }

    it('the board on show, with a video made of it: its cards, and the video\'s music for how they are heard', async () => {
        const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = 'define-symbols-view'; });
        expect(asked).toEqual([[3, ['syllables', DRUM.music]]]);
        expect(read).toEqual({ ...READ, file: 'board.json' });
    });

    it('the board on show, and no video made of it: its cards, with nothing to go by', async () => {
        const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = 'define-symbols-view'; delete p.resources; });
        expect(asked).toEqual([[3, undefined]]);
        expect(read).toEqual({ ...READ, file: 'board.json' });
    });

    it('the video on show, or one of the steps See Song makes it in: the video\'s own music, and its cards are not looked at', async () => {
        for (const view of ['order-view', 'sync-view', 'result-view']) {
            const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = view; });
            expect(asked, view).toEqual([]);
            expect(read, view).toMatchObject({ ok: true, resource: DRUM.music });
        }
    });

    it('a video that has no music in its file gives none, and its cards are not taken for it: they may be played in another order than they lie in', async () => {
        for (const view of ['order-view', 'sync-view', 'result-view']) {
            const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = view; delete p.resources; });
            expect(asked, view).toEqual([]);
            expect(read, view).toEqual({ ok: false, why: `"board.json" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}` });
        }
    });

    it('on any other view the page opens the file on its board, and so it is read: one saved while its video was being made, one of a view this version does not know, and one that says none', async () => {
        for (const view of ['loading-view', 'upload-view', 'a-later-view', undefined]) {
            const { read, asked } = await readWith(DRUM.text, (p) => { if (view === undefined) delete p.currentView; else p.currentView = view; });
            expect(asked, String(view)).toEqual([[3, ['syllables', DRUM.music]]]);
            expect(read, String(view)).toEqual({ ...READ, file: 'board.json' });
        }
        // A project that has a board only opens on it whatever view it names.
        const { asked } = await readWith(DRUM.text, (p) => { p.currentView = 'result-view'; p.mode = 'board'; });
        expect(asked).toEqual([[3, ['syllables', DRUM.music]]]);
    });

    it('a board that holds none of the cards its video was made of is asked once more, with nothing to go by: it may hold another page\'s cards, put on since', async () => {
        const board = (p: Project) => { p.currentView = 'define-symbols-view'; };
        /** Read with the first answer for the video's own cards, and the second for any cards. */
        async function readTwice(second: CardsRead) {
            const project = JSON.parse(DRUM.text) as Project, asked: unknown[] = [];
            board(project);
            const read = await readBoard(textFile('board.json', JSON.stringify(project)), async (model, of) => { asked.push(of ? of.set.id : 'any'); return of ? { ok: false, why: '' } : second; });
            return { read, asked };
        }
        expect(await readTwice(READ)).toEqual({ read: { ...READ, file: 'board.json' }, asked: ['syllables', 'any'] });
        expect(await readTwice({ ok: false, why: 'Its cards could not be checked.' })).toEqual({ read: { ok: false, why: '"board.json" was not added. Its cards could not be checked.' }, asked: ['syllables', 'any'] });
        expect(await readTwice({ ok: false, why: '' })).toEqual({ read: { ok: false, why: '"board.json" has no cards on it, so it has no music to bring in.' }, asked: ['syllables', 'any'] });
        // Where the video's own cards cannot be checked, the others are not tried: what is on the board may be those.
        const project = JSON.parse(DRUM.text) as Project, asked: unknown[] = [];
        board(project);
        await readBoard(textFile('board.json', JSON.stringify(project)), async (model, of) => { asked.push(of ? of.set.id : 'any'); return { ok: false, why: 'Its cards could not be checked.' }; });
        expect(asked).toEqual(['syllables']);
    });

    it('what the cards say of a key or a sound that is another here goes on with the music, to be told', async () => {
        const other: CardsRead = { ok: true, resource: BELLS.music, pictures: 0, unread: 0, keyNot: 65, soundHere: 'Bell' };
        expect((await readWith(DRUM.text, (p) => { p.currentView = 'define-symbols-view'; }, other)).read).toEqual({ ...other, file: 'board.json' });
    });

    it('a tune written on the stave is its own music on any view: its tiles are the stave\'s, and no cards', async () => {
        const { read, asked } = await readWith(TUNE.text, (p) => { p.currentView = 'define-symbols-view'; });
        expect(asked).toEqual([]);
        expect(read).toMatchObject({ ok: true, resource: TUNE.music, pictures: 0 });
    });

    it('a set of cards this version does not have cannot be put beside its pictures: the music in the file', async () => {
        const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = 'define-symbols-view'; p.resources![0].set = 'marimba'; });
        expect(asked).toEqual([]);
        expect(read).toMatchObject({ ok: true, resource: { ...DRUM.music, set: 'marimba' } });
    });

    it('music that could not be used is told, with why, and the cards are not read in its place', async () => {
        const { read, asked } = await readWith(DRUM.text, (p) => { p.currentView = 'define-symbols-view'; p.resources![0].definition.events[2].beats = 5; });
        expect(asked).toEqual([]);
        expect(read.ok === false && read.why).toMatch(/^"board\.json" has no music to bring in\. The music this board was made with could not be used/);
    });

    it('why the cards give no music is told of the file by its name; and where nothing on it is a card, that', async () => {
        const board = (p: Project) => { p.currentView = 'define-symbols-view'; }, unmade = (p: Project) => { board(p); delete p.resources; };
        for (const change of [board, unmade]) {
            expect((await readWith(DRUM.text, change, { ok: false, why: 'Its cards could not be checked.' })).read).toEqual({ ok: false, why: '"board.json" was not added. Its cards could not be checked.' });
        }
        expect((await readWith(DRUM.text, board, { ok: false, why: '' })).read).toEqual({ ok: false, why: '"board.json" has no cards on it, so it has no music to bring in.' });
        expect((await readWith(DRUM.text, unmade, { ok: false, why: '' })).read).toEqual({ ok: false, why: `"board.json" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}` });
    });
});

describe('a file that is not a board is refused, in words that say what would work', () => {
    const refused = async (file: ChosenFile): Promise<string> => {
        const read = await readBoard(file);
        if (read.ok !== false) throw new Error('it was read as a board');
        return read.why;
    };

    it('a file that is not a See Song file at all', async () => {
        expect(await refused(textFile('notes.txt', 'Remember the claves on Tuesday.'))).toBe(`"notes.txt" is not a See Song file. ${WHERE}`);
        expect(await refused(fileOf('picture.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])))).toBe(`"picture.png" is not a See Song file. ${WHERE}`);
        expect(await refused(fileOf('empty.json', new Uint8Array(0)))).toBe(`"empty.json" is not a See Song file. ${WHERE}`);
    });

    it('a file cut short or damaged', async () => {
        expect(await refused(textFile('cut.json', DRUM.text.slice(0, DRUM.text.length / 2)))).toBe(`"cut.json" is not a See Song file: it may be cut short or damaged. ${WHERE}`);
    });

    it('JSON that is not a See Song project says so once, and not in the project reader\'s words as well', async () => {
        for (const text of ['{"name": "something else", "items": [1, 2, 3]}', '{"app": "Another app", "version": "0.2.1", "pages": []}']) {
            expect(await refused(textFile('Register.json', text)), text).toBe(`"Register.json" is not a See Song project. ${WHERE}`);
        }
        // JSON that is no record at all is no See Song file of any kind.
        for (const text of ['[1, 2, 3]', '"a word"', '12']) {
            expect(await refused(textFile('Register.json', text)), text).toBe(`"Register.json" is not a See Song file. ${WHERE}`);
        }
    });

    it('a See Song project that its reader cannot open is told with why, in the reader\'s words', async () => {
        const text = JSON.stringify({ ...JSON.parse(DRUM.text), pages: [] });
        const why = await refused(textFile('empty.json', text));
        expect(why).not.toMatch(/\s{2,}/);
        // What the project's own reader found wrong is said, in its words: each error, and nothing that is only a warning.
        const read = migrate(JSON.parse(text));
        if (read.ok !== false) throw new Error('it was read as a project');
        const errors = read.issues.filter((i) => i.level === 'error').map((i) => i.message);
        expect(errors.length).toBeGreaterThan(0);
        expect(why).toBe(`"empty.json" could not be opened as a See Song project. The project has no pages. ${WHERE}`);
        expect(errors).toEqual(['The project has no pages.']);
    });

    it('a See Song project that is not a board: a song\'s video has no music of cards to bring in', async () => {
        const project = JSON.parse(DRUM.text) as Record<string, unknown>;
        delete project.resources;
        expect(await refused(textFile('song.json', JSON.stringify(project)))).toBe(
            `"song.json" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}`,
        );
    });

    it('a package that cannot be opened', async () => {
        const pkg = await writePackage({ project: bytesOf(DRUM.text), assets: [], extras: [] }, { created: '2026-12-28T00:00:00.000Z' });
        const why = await refused(fileOf('broken.seesong', pkg.slice(0, pkg.length - 40)));
        expect(why.startsWith('"broken.seesong" could not be opened: ')).toBe(true);
    });

    it('a file too large to be a board is not looked into', async () => {
        const big: ChosenFile = { name: 'huge.seesong', arrayBuffer: () => Promise.resolve(new ArrayBuffer(BOARD_FILE_MOST + 1)) };
        expect(await refused(big)).toBe('"huge.seesong" is too large to be a board.');
        // One of exactly the most is looked into (and is no See Song file, being empty of anything).
        const most: ChosenFile = { name: 'most.seesong', arrayBuffer: () => Promise.resolve(new ArrayBuffer(BOARD_FILE_MOST)) };
        expect(await refused(most)).toBe(`"most.seesong" is not a See Song file. ${WHERE}`);
    });

    it('a file that says how large it is, as a file chosen on a page does, is not read into memory to find out', async () => {
        let read = 0;
        const sized = (name: string, size: number): ChosenFile => ({ name, size, arrayBuffer: () => { read++; return Promise.resolve(new ArrayBuffer(8)); } });
        expect(await refused(sized('film.seesong', BOARD_FILE_MOST + 1))).toBe('"film.seesong" is too large to be a board.');
        expect(read).toBe(0);
        // One of exactly the most is read, and then looked into.
        expect(await refused(sized('most.seesong', BOARD_FILE_MOST))).toBe(`"most.seesong" is not a See Song file. ${WHERE}`);
        expect(read).toBe(1);
    });

    it('a board whose music the project\'s reader could not use is told so, with the reader\'s own reason: it is a board, and is not told it is none', async () => {
        // A card of five beats: no card is, so the reader leaves the board's music out and says why.
        const project = JSON.parse(DRUM.text);
        project.resources.find((r: { id: string }) => r.id === 'board').definition.events[2].beats = 5;
        const why = await refused(textFile('drum.json', JSON.stringify(project)));
        expect(why.startsWith('"drum.json" has no music to bring in. The music this board was made with could not be used')).toBe(true);
        expect(why).toContain('so it was left out');
        expect(why).not.toContain('cannot be a part');
    });

    it('a file that cannot be read', async () => {
        const gone: ChosenFile = { name: 'gone.json', arrayBuffer: () => Promise.reject(new Error('NotFoundError')) };
        expect(await refused(gone)).toBe('"gone.json" could not be read.');
    });
});
