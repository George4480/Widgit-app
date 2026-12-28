// A board sent from a Create page straight to the Ensemble page, without a file in between.
//
// A teacher making a board in Rhythm, Pitch or Notation can use it in a piece at once ("Use in Ensemble"). What goes
// is a copy of the board's music, the same a saved board's file would give (a BoardResource): the board is not
// changed, and is not tied to the piece afterwards. It waits on the device, under one name, until the Ensemble page
// takes it, which it does once. A saved board's file is still the way to bring in a board made on another device.
//
// What waits is text, checked when it is taken as a file's would be: the page that takes it did not write it, and
// trusts nothing in it. Nothing here reaches for a page or a device's storage: text in, text out.

import { resourceProblem, type BoardResource } from '../project/resources';

/** Where a board that has been sent waits, in the device's storage, for the Ensemble page to take it. */
export const SENT_KEY = 'seesong.ensemble.board';
/** What the text says it is, and the version of that. */
export const SENT = 'seesong-board-sent';
export const SENT_FORMAT = 1;
/** The longest text taken: a board's music is some thousands of characters. */
export const SENT_MOST = 1024 * 1024;

/** A board on its way to a piece. */
export interface BoardSent {
    /** The board's music: what a part is a copy of. */
    readonly resource: BoardResource;
    /** How many pictures of a teacher's own are on the board. They are no part of its music, and do not go with it. */
    readonly pictures: number;
    /** When it was sent (an ISO date and time). */
    readonly sent: string;
}

/** The text that waits for the Ensemble page. */
export function writeSent(board: BoardSent): string {
    return JSON.stringify({ file: SENT, format: SENT_FORMAT, sent: board.sent, pictures: board.pictures, resource: board.resource });
}

export type SentRead = ({ readonly ok: true } & BoardSent) | { readonly ok: false; readonly why: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The board in the text that was waiting, or why it gives none. A board whose music cannot be used is not taken in
 * part, and nothing that is missing is made up.
 */
export function readSent(text: string): SentRead {
    const no = (why: string): SentRead => ({ ok: false, why });
    if (text.length > SENT_MOST) return no('It is too large to be a board\'s music.');
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return no('It is not a board sent from a Create page.');
    }
    if (!isRecord(raw) || raw.file !== SENT) return no('It is not a board sent from a Create page.');
    if (typeof raw.format !== 'number' || !Number.isInteger(raw.format) || raw.format < 1) return no('It does not say which kind of board it is.');
    if (raw.format > SENT_FORMAT) return no('It was sent by a newer version of SeeSong than this page is. Load both pages again, and send the board once more.');
    const problem = resourceProblem(raw.resource);
    if (problem !== null) return no(`Its music cannot be used: ${problem}.`);
    const pictures = typeof raw.pictures === 'number' && Number.isInteger(raw.pictures) && raw.pictures > 0 ? raw.pictures : 0;
    const sent = typeof raw.sent === 'string' && !Number.isNaN(Date.parse(raw.sent)) ? raw.sent : '';
    if (sent === '') return no('It does not say when it was sent.');
    return { ok: true, resource: raw.resource as BoardResource, pictures, sent };
}
