// A piece kept as a file of its own: an arrangement, whole, with what says the file is one.
//
// A piece is not a board. A board's file is a project (src/project): pages of cards, pictures, a song. A piece has no
// pages, and a project with none is refused by every build that reads projects; and a build older than the piece would
// drop a part of a project it did not know when it next saved, so a piece kept inside a project could be lost by being
// opened. So a piece is a file of its own kind, which a build that does not know it refuses whole and leaves alone.
//
// Everything a piece is made of is in it: each part's music as it was brought in, where it comes in, what it does when
// its music ends, how it is shown and heard, and where it came from; the tempo, the time, the count-in, the steady beat
// and the ending. The boards the parts were made from are not needed to open it. Nothing here reaches for a page or a
// disk: text in, text out.

import { ARRANGEMENT_VERSION, validateArrangement, type Arrangement } from './arrangement';

/** What a piece's file says it is. */
export const PIECE_FILE = 'seesong-piece';
/** The version of the file: what is around the piece. The piece inside says its own (ARRANGEMENT_VERSION). */
export const PIECE_FILE_FORMAT = 1;
/** The largest text read as a piece. The largest piece there can be is some hundreds of thousands of characters. */
export const PIECE_FILE_MOST = 4 * 1024 * 1024;
/** How many pieces put away are kept on a device: past that, the one put away longest ago goes. */
export const ASIDE_MOST = 8;
/** How many characters they may take together. A device gives a site a few million for all it keeps, and the piece on show is kept there too. */
export const ASIDE_ROOM = 2_000_000;

/** A piece's file, as it is written. */
export interface PieceFile {
    readonly file: typeof PIECE_FILE;
    readonly format: typeof PIECE_FILE_FORMAT;
    /** When it was written (an ISO date and time), where that was given. Said to a person; nothing is decided by it. */
    readonly saved?: string;
    readonly piece: Arrangement;
}

const FILE_KEYS: readonly string[] = ['file', 'format', 'saved', 'piece'];

/** The text of a piece's file. The piece is written as it is: nothing is left out of it and nothing added to it. */
export function writePiece(piece: Arrangement, saved?: string): string {
    const file: PieceFile = { file: PIECE_FILE, format: PIECE_FILE_FORMAT, ...(saved === undefined ? {} : { saved }), piece };
    return `${JSON.stringify(file, null, 2)}\n`;
}

/** A name as a file's can be: with what a file name cannot hold taken out, and no longer than one may well be; `or` where nothing is left of it. */
export function fileTitle(title: string, or = 'Piece'): string {
    const base = title.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80).trim();
    return base === '' ? or : base;
}

/** What a file is called for a piece: its name, and what says it is a piece. */
export const pieceFileName = (piece: Pick<Arrangement, 'title'>): string => `${fileTitle(piece.title)}.seesong-piece.json`;

/** What reading a file as a piece gives: the piece, with anything in the file that was left out and why; or why not. */
export type PieceRead =
    | { readonly ok: true; readonly piece: Arrangement; readonly notes: readonly string[] }
    /** `what` says what the file is, where that is known: a board, a piece from a newer version, or not known. */
    | { readonly ok: false; readonly what: 'board' | 'newer' | 'unknown' | 'damaged'; readonly why: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The piece in a file's text, or why it gives none. A file is whatever was found on a disk, so nothing is taken on
 * trust: the piece is checked as any arrangement is (validateArrangement), and one that does not pass is not opened in
 * part. What the file holds that this version does not know is said, never passed over in silence; and nothing that is
 * missing is made up.
 */
export function readPiece(text: string): PieceRead {
    const no = (what: 'board' | 'newer' | 'unknown' | 'damaged', why: string): PieceRead => ({ ok: false, what, why });
    if (text.length > PIECE_FILE_MOST) return no('unknown', 'It is too large to be a piece.');
    let raw: unknown;
    try {
        raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    } catch {
        return no('unknown', 'It is not a piece saved from this page.');
    }
    if (!isRecord(raw)) return no('unknown', 'It is not a piece saved from this page.');
    if (raw.file !== PIECE_FILE) {
        // A board saved in Rhythm, Pitch or Notation is a project: it has pages.
        if (Array.isArray(raw.pages)) return no('board', 'It is a board, not a piece.');
        return no('unknown', 'It is not a piece saved from this page.');
    }
    if (typeof raw.format !== 'number' || !Number.isInteger(raw.format) || raw.format < 1) return no('damaged', 'It says it is a piece, but not which kind of file it is: it has been changed since it was saved.');
    if (raw.format > PIECE_FILE_FORMAT) return no('newer', `It was saved by a newer version of SeeSong (a piece file of kind ${raw.format}; this version reads kind ${PIECE_FILE_FORMAT}). Nothing of it was opened.`);
    const problems = validateArrangement(raw.piece);
    if (problems.length > 0) {
        // A piece made by a newer version of the arrangement itself is said as that, not as damage.
        const version = isRecord(raw.piece) ? raw.piece.version : undefined;
        if (typeof version === 'number' && Number.isInteger(version) && version > ARRANGEMENT_VERSION) return no('newer', `It was saved by a newer version of SeeSong (a piece of kind ${version}; this version reads kind ${ARRANGEMENT_VERSION}). Nothing of it was opened.`);
        const first = problems[0];
        const more = problems.length - 1;
        return no('damaged', `The piece in it cannot be read: ${first.path === '' ? '' : `"${first.path}" `}${first.message} ${more > 0 ? `${more} more ${more === 1 ? 'thing is' : 'things are'} wrong with it. ` : ''}Nothing of it was opened.`);
    }
    const notes = Object.keys(raw).filter((key) => !FILE_KEYS.includes(key)).map((key) => `The file also holds "${key}", which this version of SeeSong does not know: it was left out.`);
    if (raw.saved !== undefined && typeof raw.saved !== 'string') notes.push('When the file was saved is not written as a date: it was left out.');
    return { ok: true, piece: raw.piece as Arrangement, notes };
}

/**
 * How many of the last of these texts there is room for: pieces put away, the last put away at the end. The last is
 * always among them, however long it is: whether it can be kept is then for the device to say.
 */
export function roomAside(texts: readonly string[]): number {
    let room = ASIDE_ROOM, kept = 0;
    for (const text of texts.slice(-ASIDE_MOST).reverse()) {
        room -= text.length;
        if (room < 0 && kept > 0) break;
        kept += 1;
    }
    return kept;
}

/**
 * Pieces put away, as the one text they are kept on a device as: each is the text it was kept as itself, the last put
 * away at the end. As many of the last as there is room for are in it, and each of those whole. The texts are not read:
 * a piece kept by a newer version is among them as it is, for the version that can read it.
 */
export function writeAside(texts: readonly string[]): string {
    return JSON.stringify(texts.slice(texts.length - roomAside(texts)));
}

/** The texts of the pieces put away, in the order they went: none where the text is not one written here. */
export function readAside(text: string): string[] {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return [];
    }
    return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === 'string') : [];
}
