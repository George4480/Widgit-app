// Reading a board a teacher saved, to bring its music into a piece (src/ensemble/read-board.ts): a JSON file as Save
// writes it or a package as Save all does, read with the project's own readers; and every file that is not a board
// refused in words that say what would work. The file is read and never written.
import { describe, expect, it } from 'vitest';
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
        expect(read).toEqual({ ok: true, resource: DRUM.music, file: 'Year 3 claves.json', pictures: 0 });
    });

    it('a tune written on the stave: its music with how its notes are shown', async () => {
        const read = await readBoard(textFile(TUNE.name, TUNE.text));
        expect(read).toEqual({ ok: true, resource: TUNE.music, file: 'My Notation board.json', pictures: 0 });
        expect(read.ok && read.resource.stave).toEqual({ colours: false, names: true });
    });

    it('a package, as Save all writes it: the same music as the JSON file inside it', async () => {
        const pkg = await writePackage({ project: bytesOf(DRUM.text), assets: [], extras: [] }, { created: '2026-12-28T00:00:00.000Z' });
        const read = await readBoard(fileOf('Year 3 claves.seesong', pkg));
        expect(read).toEqual({ ok: true, resource: DRUM.music, file: 'Year 3 claves.seesong', pictures: 0 });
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

    it('JSON that is not a See Song project', async () => {
        const text = '{"name": "something else", "items": [1, 2, 3]}';
        const why = await refused(textFile('other.json', text));
        expect(why.startsWith('"other.json" could not be opened as a See Song project.')).toBe(true);
        expect(why.endsWith(WHERE)).toBe(true);
        expect(why).not.toMatch(/\s{2,}/);
        // What the project's own reader found wrong is said, in its words: each error, and nothing that is only a warning.
        const read = migrate(JSON.parse(text));
        if (read.ok !== false) throw new Error('it was read as a project');
        const errors = read.issues.filter((i) => i.level === 'error').map((i) => i.message);
        expect(errors.length).toBeGreaterThan(0);
        expect(why).toBe(`"other.json" could not be opened as a See Song project. ${errors.join(' ')} ${WHERE}`);
    });

    it('a See Song project that is not a board: a song\'s video has no music of cards to bring in', async () => {
        const project = JSON.parse(DRUM.text) as Record<string, unknown>;
        delete project.resources;
        expect(await refused(textFile('song.json', JSON.stringify(project)))).toBe(
            `"song.json" is a See Song project, but not a board made from cards or a tune written on the stave, so it has no music to bring in. ${WHERE}`,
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
        expect(why).not.toContain('not a board made from cards');
    });

    it('a file that cannot be read', async () => {
        const gone: ChosenFile = { name: 'gone.json', arrayBuffer: () => Promise.reject(new Error('NotFoundError')) };
        expect(await refused(gone)).toBe('"gone.json" could not be read.');
    });
});
