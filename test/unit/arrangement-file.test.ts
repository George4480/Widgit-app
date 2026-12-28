// A piece kept as a file of its own (src/music/arrangement-file.ts): what is written, that it reads back as the piece
// it was, and what a file that is not a piece, or not one this version can read, is told to be. No page and no disk:
// text out, text in.
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_VERSION, validateArrangement, type Arrangement } from '../../src/music/arrangement';
import { PIECE_FILE, PIECE_FILE_FORMAT, PIECE_FILE_MOST, pieceFileName, readPiece, writePiece } from '../../src/music/arrangement-file';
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
        expect(file.piece.version).toBe(ARRANGEMENT_VERSION);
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
        const newerPiece = withFile((f) => { (f.piece as Record<string, unknown>).version = 2; });
        expect(whatOf(newerPiece)).toBe('newer');
        expect(whyOf(newerPiece)).toBe('It was saved by a newer version of SeeSong (a piece of kind 2; this version reads kind 1). Nothing of it was opened.');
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
