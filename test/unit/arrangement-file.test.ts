// A piece kept as a file of its own (src/music/arrangement-file.ts): what is written, that it reads back as the piece
// it was, and what a file that is not a piece, or not one this version can read, is told to be. No page and no disk:
// text out, text in.
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_VERSION, validateArrangement, type Arrangement } from '../../src/music/arrangement';
import { ASIDE_MOST, ASIDE_ROOM, PIECE_FILE, PIECE_FILE_FORMAT, PIECE_FILE_MOST, pieceFileName, readAside, readPiece, roomAside, writeAside, writePiece } from '../../src/music/arrangement-file';
import { demoArrangement } from '../../src/teach/arrangement-demo';

const EXAMPLE = demoArrangement('piece-example');
/** The example with everything a piece may say and need not: an ending, a number of times, a tonic put somewhere else. */
const FULL: Arrangement = {
    ...EXAMPLE,
    title: 'Autumn song',
    ends: 16,
    parts: EXAMPLE.parts.map((part, i) => i === 0 ? { ...part, entry: { ...part.entry, times: 3 } }
        : part.music.kind === 'pitch' && part.music.tonal === 'do' ? { ...part, tonic: 62 }
        : part),
};

describe('a piece is written as a file of its own', () => {
    it('the example with everything said is a piece: what is tested below is tested on a real one', () => {
        expect(validateArrangement(EXAMPLE)).toEqual([]);
        expect(validateArrangement(FULL)).toEqual([]);
        expect(FULL.parts[0].entry.times).toBe(3);
        expect(FULL.parts.some((p) => p.tonic === 62)).toBe(true);
    });

    it('the file says what it is and which kind, then the piece as it is: nothing left out, nothing added', () => {
        const text = writePiece(FULL, '2026-12-28T10:00:00.000Z');
        const file = JSON.parse(text);
        expect(Object.keys(file)).toEqual(['file', 'format', 'saved', 'piece']);
        expect([file.file, file.format, file.saved]).toEqual([PIECE_FILE, PIECE_FILE_FORMAT, '2026-12-28T10:00:00.000Z']);
        expect([PIECE_FILE, PIECE_FILE_FORMAT]).toEqual(['seesong-piece', 1]);
        expect(file.piece).toEqual(FULL);
        // (The first that has everything in it, which the newest here need not be: a rhythm on a line, and no broken beats.)
        expect(file.piece.version).toBe(2);
        expect(ARRANGEMENT_VERSION).toBe(3);
        // A text a person can open and read: one thing to a line, and a last line that ends.
        expect(text.endsWith('}\n')).toBe(true);
        expect(text.split('\n').length).toBeGreaterThan(50);
        // When it was saved is said only where it was given.
        expect(Object.keys(JSON.parse(writePiece(FULL)))).toEqual(['file', 'format', 'piece']);
        // The piece itself is not touched by being written.
        expect(Object.isFrozen(FULL) || JSON.stringify(FULL) === JSON.stringify(file.piece)).toBe(true);
    });

    it('it reads back as the piece it was, in everything: the parts, where they come in, how they are shown and heard, and where they came from', () => {
        for (const piece of [EXAMPLE, FULL]) {
            const read = readPiece(writePiece(piece, '2026-12-28T10:00:00.000Z'));
            expect(read).toEqual({ ok: true, piece, notes: [] });
            // And written again, it is the same text: nothing drifts from one save to the next.
            if (read.ok) expect(writePiece(read.piece, '2026-12-28T10:00:00.000Z')).toBe(writePiece(piece, '2026-12-28T10:00:00.000Z'));
        }
        // A mark at the start of the text, which some programs put there, is passed over.
        expect(readPiece(`\ufeff${writePiece(EXAMPLE)}`)).toEqual({ ok: true, piece: EXAMPLE, notes: [] });
    });

    it('the file is named after the piece, with what a file name cannot hold taken out', () => {
        expect(pieceFileName({ title: 'Autumn song' })).toBe('Autumn song.seesong-piece.json');
        expect(pieceFileName({ title: '  Year 3/4: "Samba"?  ' })).toBe('Year 3 4 Samba.seesong-piece.json');
        expect(pieceFileName({ title: '...' })).toBe('Piece.seesong-piece.json');
        expect(pieceFileName({ title: 'Été à la plage' })).toBe('Été à la plage.seesong-piece.json');
        expect(pieceFileName({ title: 'x'.repeat(200) })).toBe(`${'x'.repeat(80)}.seesong-piece.json`);
        // Cut between two letters, and not through one: a picture of a note is two units long.
        expect(pieceFileName({ title: `A${'\u{1F3B5}'.repeat(59)}` })).toBe(`A${'\u{1F3B5}'.repeat(39)}.seesong-piece.json`);
    });
});

describe('a file that is not a piece this version can read is told to be what it is, and nothing of it is opened', () => {
    const whatOf = (text: string) => { const r = readPiece(text); return r.ok === false ? r.what : 'opened'; };
    const whyOf = (text: string) => { const r = readPiece(text); return r.ok === false ? r.why : ''; };
    const withFile = (change: (file: Record<string, unknown>) => void): string => {
        const file = JSON.parse(writePiece(FULL)) as Record<string, unknown>;
        change(file);
        return JSON.stringify(file);
    };

    it('what is not a piece at all: not this kind of text, or a board', () => {
        for (const text of ['', 'do re mi', '[1, 2]', '"piece"', 'null', '{}', '{"file": "something-else", "format": 1}']) expect(whatOf(text), text).toBe('unknown');
        expect(whyOf('do re mi')).toBe('It is not a piece saved from this page.');
        // A board saved in Rhythm, Pitch or Notation is a project, with pages: it is said to be a board.
        expect(readPiece('{"version": "0.2.1", "pages": [{}], "resources": {}}')).toEqual({ ok: false, what: 'board', why: 'It is a board, not a piece.' });
        expect(whatOf(' '.repeat(PIECE_FILE_MOST + 1))).toBe('unknown');
        expect(whyOf(' '.repeat(PIECE_FILE_MOST + 1))).toBe('It is too large to be a piece.');
    });

    it('a piece from a newer version: said to be that, with both kinds named', () => {
        const newerFile = withFile((f) => { f.format = 2; });
        expect(whatOf(newerFile)).toBe('newer');
        expect(whyOf(newerFile)).toBe('It was saved by a newer version of SeeSong (a piece file of kind 2; this version reads kind 1). Nothing of it was opened.');
        const newerPiece = withFile((f) => { (f.piece as Record<string, unknown>).version = 4; });
        expect(whatOf(newerPiece)).toBe('newer');
        expect(whyOf(newerPiece)).toBe('It was saved by a newer version of SeeSong (a piece of kind 4; this version reads kind 3). Nothing of it was opened.');
    });

    it('a piece as every version before this one wrote it, with no rhythm on a line, opens as it was and is written again as it was, for those versions to open', () => {
        const old: Arrangement = { ...FULL, version: 1, parts: FULL.parts.map((p) => (p.shown.as === 'line' ? { ...p, shown: { as: 'cards', set: 'syllables' } } : p)) };
        const text = writePiece(old, '2026-12-28T10:00:00.000Z');
        const read = readPiece(text);
        expect(read).toEqual({ ok: true, piece: old, notes: [] });
        if (read.ok) expect(writePiece(read.piece, '2026-12-28T10:00:00.000Z')).toBe(text);
    });

    it('a rhythm on a line in a piece that says it is of the first version is a file that has been changed since it was saved', () => {
        const older = withFile((f) => { (f.piece as Record<string, unknown>).version = 1; });
        expect(readPiece(older)).toEqual({ ok: false, what: 'damaged',
            why: 'The piece in it cannot be read: "parts[0].shown" is one line, which a piece of version 1 has not: it is a piece of version 2. Nothing of it was opened.' });
    });

    it('a piece that has been changed since it was saved: what is wrong is said, and it is not opened in part', () => {
        for (const format of [undefined, 0, 1.5, '1', null]) expect(whatOf(withFile((f) => { f.format = format; })), String(format)).toBe('damaged');
        const fast = withFile((f) => { (f.piece as Record<string, unknown>).tempo = 500; });
        expect(readPiece(fast)).toEqual({ ok: false, what: 'damaged', why: 'The piece in it cannot be read: "tempo" must be a whole number of beats a minute from 40 to 160. Nothing of it was opened.' });
        // More than one thing wrong: the first is said, and how many more.
        const two = withFile((f) => { const p = f.piece as Record<string, unknown>; p.tempo = 500; p.countIn = -1; });
        expect(whyOf(two)).toMatch(/^The piece in it cannot be read: "tempo" must be .+ 1 more thing is wrong with it\. Nothing of it was opened\.$/);
        // No piece in it, or one with something in it this version does not know: not a piece it can open.
        expect(whatOf(withFile((f) => { delete f.piece; }))).toBe('damaged');
        expect(whyOf(withFile((f) => { delete f.piece; }))).toBe('The piece in it cannot be read: An arrangement is an object. Nothing of it was opened.');
        expect(whatOf(withFile((f) => { (f.piece as Record<string, unknown>).swing = true; }))).toBe('damaged');
        // A part with no music is not opened as a part with none.
        expect(whatOf(withFile((f) => { delete ((f.piece as { parts: Record<string, unknown>[] }).parts[0]).music; }))).toBe('damaged');
    });

    it('what the file holds around the piece that this version does not know is said, and the piece is opened', () => {
        const extra = readPiece(withFile((f) => { f.colour = 'blue'; f.saved = 5; }));
        expect(extra).toEqual({ ok: true, piece: FULL, notes: [
            'The file also holds "colour", which this version of SeeSong does not know: it was left out.',
            'When the file was saved is not written as a date: it was left out.',
        ] });
    });
});

describe('the pieces put away are kept on the device together', () => {
    it('each as the text it was kept as itself, in the order they went: read back, they are the same texts, and each is its piece', () => {
        const texts = [writePiece(FULL, '2026-12-28T10:00:00.000Z'), writePiece(EXAMPLE)];
        const back = readAside(writeAside(texts));
        expect(back).toEqual(texts);
        expect(back.map((text) => { const read = readPiece(text); return read.ok === true ? read.piece : null; })).toEqual([FULL, EXAMPLE]);
        expect(readAside(writeAside([]))).toEqual([]);
    });

    it('one this version cannot read is among them as it is, for the version that can', () => {
        const later = '{"file":"seesong-piece","format":7,"anything":["at all"]}';
        expect(readAside(writeAside([later, writePiece(EXAMPLE)]))[0]).toBe(later);
    });

    it('the last eight are kept, and the one put away longest ago goes first', () => {
        expect(ASIDE_MOST).toBe(8);
        const texts = Array.from({ length: 11 }, (_, i) => `piece ${i + 1}`);
        expect(readAside(writeAside(texts))).toEqual(texts.slice(3));
        expect(readAside(writeAside(texts.slice(0, 8)))).toEqual(texts.slice(0, 8));
    });

    it('no more of them than there is room for, each of those whole, and always the last put away', () => {
        const long = (name: string, part: number): string => name.padEnd(Math.floor(ASIDE_ROOM * part), '.');
        // Together exactly as much as there is room for: all of them. One character more, and the first of them goes.
        const half = long('a', 0.5), other = long('b', 0.5);
        expect(readAside(writeAside([half, other]))).toEqual([half, other]);
        expect(readAside(writeAside([`${half}.`, other]))).toEqual([other]);
        // What went before one there was no room for goes with it, though it would have fitted: what is kept is the last of
        // them, with none missing from between.
        expect(readAside(writeAside(['short', long('c', 0.9), long('d', 0.2)]))).toEqual([long('d', 0.2)]);
        // The room for them all is a good deal less than a device gives a site (some five million characters), with the
        // piece on show kept beside them.
        expect(ASIDE_ROOM).toBeLessThanOrEqual(2_500_000);
    });

    it('how many of them there is room for is known before they are written, and is as many as are written', () => {
        const long = (letter: string, share: number) => letter.repeat(Math.round(ASIDE_ROOM * share));
        const kept = (texts: readonly string[]) => readAside(writeAside(texts)).length;
        for (const [texts, room] of [
            [[], 0], [['one'], 1], [Array.from({ length: 8 }, (_, i) => `piece ${i}`), 8], [Array.from({ length: 11 }, (_, i) => `piece ${i}`), 8],
            [[long('a', 0.5), long('b', 0.5)], 2], [['short', long('c', 0.9), long('d', 0.2)], 1], [[long('e', 0.6), 'short', long('f', 0.5)], 2],
            // The last is among them however long it is: the piece a teacher has just put away is offered to the device,
            // which may refuse it and is then said to have, and is never dropped here without a word.
            [[long('g', 1.5)], 1], [['short', long('h', 1.5)], 1],
        ] as const) {
            expect(roomAside(texts)).toBe(room);
            expect(kept(texts)).toBe(room);
        }
    });

    it('a text that was not written here holds none of them; and what is in it that is no text is left out', () => {
        for (const text of ['', 'hello', 'null', '7', '"a piece"', '{"0":"a piece"}']) expect(readAside(text), text).toEqual([]);
        expect(readAside('["one", 2, null, {"piece": 1}, "two"]')).toEqual(['one', 'two']);
    });
});
