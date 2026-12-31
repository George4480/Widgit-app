// A part of a piece, open on the page it was made on, and its way back into the piece.
//
// On the Ensemble page a teacher presses Edit on a part: its music, as the board it was made on (boardOf), goes to the
// Create page that makes such boards, in the same tab. There it is changed as any board is, and Update sends it back,
// where that part of that piece has the new music (updatePart). Nothing is updated without that press: until then the
// piece is as it was, and so is every other part and every other piece.
//
// Both ways it waits in one place in the tab's own storage, so two tabs with a part open each have their own, and it goes
// when the tab does. The address says only that a part is open (PART_HASH in src/teach/place.ts), and nothing of the
// music. It stays there once the piece has taken it, so that the page loaded again, or come back to, has the part as it
// last was.
//
// Which part it is, is known by the piece's id, the part's, and the board it was made from (a digest of its music). Ids
// alone do not tell: every example piece has the same one, and a part added after another was taken out can be given its
// id. The digest is of each board the part has been since it was opened, so that Undo on the Ensemble page, then Back and
// Update again, still finds it. Where the piece has another board in that place, of the same kind and name, the part has
// been changed since by another tab: it is still the part, and the teacher is asked before this board takes the other's
// place.
//
// What goes back is the whole board, and with it the board it was before: what the two have the same was not chosen there,
// and is left as the piece has it (updatePart).
//
// Text, checked as it is read: the page that reads it did not write it. Pure: nothing here reaches for a page or a
// device's storage.

import type { Arrangement, Part } from '../music/arrangement';
import { resourceProblem, type BoardResource } from '../project/resources';
import { digestOf } from './arrangement';
import { updatePart, type Edit } from './arrangement-edit';

/** Where a part that is open waits, in the tab's own storage. */
export const OPEN_KEY = 'seesong.make.part';
/** What the text says it is, and the version of that. */
const OPEN = 'seesong-part-open';
const OPEN_FORMAT = 1;
/** The longest text taken: a board's music is some thousands of characters. */
const OPEN_MOST = 1024 * 1024;

export interface PartOpen {
    /** The piece's id, the part's id in it, and what the part is called there. */
    readonly piece: string;
    readonly id: string;
    readonly name: string;
    /** The digest of each board it has been: the one it was made from when it was opened, and each that has gone back since. */
    readonly was: readonly string[];
    /** Its music, as the board its page makes: as the part had it, or as it last went back. */
    readonly board: BoardResource;
    /** When it was sent back (an ISO date and time), while the piece has still to take it; otherwise null. */
    readonly back: string | null;
    /** On its way back, the board it was before: as its page was given it, or as it last went. Otherwise null. */
    readonly before: BoardResource | null;
    /** Whether the piece could not take it when it came, so that what was changed is in no piece yet. */
    readonly left: boolean;
}

/** The part of a piece as it is opened: `board` is what boardOf gave for it. A part that came from no board has none to be opened as (null). */
export const openedPart = (arr: Arrangement, part: Part, board: BoardResource): PartOpen | null =>
    (part.from === null ? null : { piece: arr.id, id: part.id, name: part.name, was: [part.from.digest], board, back: null, before: null, left: false });

/** The same part known by this board too. */
const knownBy = (open: PartOpen, digest: string): PartOpen => (open.was.includes(digest) ? open : { ...open, was: [...open.was, digest] });

/**
 * The same part on its way back to its piece as `board`: known by that board too from now on, and opened again as it. Sent
 * once more before the piece has taken it, it is a change from what the piece still has.
 */
export const sentBack = (open: PartOpen, board: BoardResource, on: string): PartOpen =>
    ({ ...knownBy(open, digestOf(board)), board, back: on, before: open.before ?? open.board, left: false });

/** The same part once its piece has been given it: taken, or left (`took` false) as the piece could not have it. */
export const cameBack = (open: PartOpen, took: boolean): PartOpen => ({ ...open, back: null, before: took ? null : open.before, left: !took });

/** The part in the place of the one that was opened: the same piece, and the same part of it by its id. */
const inItsPlace = (arr: Arrangement | null, open: PartOpen): Part | undefined => (arr?.id === open.piece ? arr.parts.find((p) => p.id === open.id) : undefined);

/** The part that was opened, if it is still in the piece: in its place, made from a board it is known by. */
export function partOpened(arr: Arrangement | null, open: PartOpen): Part | null {
    const part = inItsPlace(arr, open);
    return part && part.from !== null && open.was.includes(part.from.digest) ? part : null;
}

/**
 * The part that was opened, where it has been changed since by another tab: it is in its place, of the same kind and under
 * the same name, but made from a board this one does not know. Null where it is as it is known, and where it has gone.
 */
export function partChanged(arr: Arrangement | null, open: PartOpen): Part | null {
    const part = inItsPlace(arr, open);
    return part && part.from !== null && part.name === open.name && madeAs(part) === open.board.set && !open.was.includes(part.from.digest) ? part : null;
}

/** The same part, known as `part` is made now as well: the teacher has been told that it was changed, and would have this board in its place. */
export const inPlaceOf = (open: PartOpen, part: Part): PartOpen => (part.from === null ? open : knownBy(open, part.from.digest));

/** The page a part's board is made on, as its board names it: a tune on the stave says its cards are the stave (partOf). */
const madeAs = (part: Part): string | undefined => (part.from?.set === 'stave' ? 'notation' : part.from?.set);

/**
 * The piece with the part brought up to date, as updatePart has it; or null where the piece has not got the part as it is
 * known here (another piece is on show; it was taken out, or changed by another tab): then nothing is put in its place.
 */
export function bringBack(arr: Arrangement | null, open: PartOpen): Edit | null {
    const part = partOpened(arr, open);
    return arr === null || part === null ? null : updatePart(arr, part.id, open.board, open.back ?? undefined, open.before ?? undefined);
}

/** The text that waits. */
export const writeOpen = ({ piece, id, name, was, board, back, before, left }: PartOpen): string =>
    JSON.stringify({ file: OPEN, format: OPEN_FORMAT, piece, id, name, was, back, left, board, before });

export type OpenRead = { readonly ok: true; readonly open: PartOpen } | { readonly ok: false; readonly why: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= most;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

/** The part in the text that was waiting, or why it gives none: nothing of it is taken in part, and nothing missing is made up. */
export function readOpen(text: string): OpenRead {
    const no = (why: string): OpenRead => ({ ok: false, why });
    const not = 'What was opened is not a part of a piece.';
    if (text.length > OPEN_MOST) return no(not);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return no(not); }
    if (!isRecord(raw) || raw.file !== OPEN || typeof raw.format !== 'number') return no(not);
    if (raw.format !== OPEN_FORMAT) return no('The part was opened by another version of SeeSong than this page is.');
    const { piece, id, name, was, back, left, board, before } = raw;
    if (!isText(piece, 64) || !isText(id, 64) || !isText(name, 120) || !(back === null || isText(back, 40)) || typeof left !== 'boolean') return no(not);
    if (!Array.isArray(was) || was.length === 0 || !was.every((d) => typeof d === 'string' && DIGEST.test(d))) return no(not);
    const problem = resourceProblem(board) ?? (before === null ? null : resourceProblem(before));
    if (problem !== null) return no(`The part's music cannot be used: ${problem}.`);
    return { ok: true, open: { piece, id, name, was, back: back as string | null, before: before as BoardResource | null, left, board: board as BoardResource } };
}
