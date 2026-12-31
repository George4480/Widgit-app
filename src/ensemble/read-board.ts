// Reading a board a teacher saved in Rhythm, Pitch or Notation, to bring its music into a piece as a part.
//
// A board is saved as a project: a JSON file (Save) or a package with its pictures and sounds (Save all). Either is read
// here with the project's own readers (src/project), as See Song reads it, and only the board's music is taken. The file
// is read and never written: a part is a copy of what was in it.
//
// What is taken is what is on show in the file, as it is on the page the file is opened on. Where that is a board of cards,
// it is the cards on it now (board-cards.ts), whether or not a video has been made of it. Where it is the board's video, it
// is the music the video was made with (`resources`, format 0.2.1), and so it is for a tune written on the stave, which
// keeps its music at every change. A video that has none of its own in the file gives none: its cards may be played in
// another order than they lie in, or more than once. The video is on show on three views only: a file saved on any other,
// as while its video was being made, opens on its board, and is read so.
//
// It is given a file's name and its bytes, and what reads the cards; it reaches for no page itself.

import { migrate } from '../project/migrate';
import { readPackage, sniffProjectFile } from '../project/package';
import { boardResourceOf, type BoardResource } from '../project/resources';
import { resourceSetFor } from '../teach/resource-sets';
import { readCards } from './board-cards';

export type BoardRead =
    /**
     * `pictures`: how many of the board's pictures its video does not play (a teacher's own, or another page's cards). They
     * are no part of its music, so they are not in a part made from it: whoever brings the board in is told. And `unread`:
     * how many cards of its own are not in it either, since how long they are held could not be read. `keyHere`: the key it
     * is in here, where the file does not say one and its cards need one. `keyNot`: the same, where the file says a key this
     * version does not offer; and `soundHere`: its sound's name here, where the file names one this version does not have.
     */
    | { readonly ok: true; readonly resource: BoardResource; readonly file: string; readonly pictures: number; readonly unread: number; readonly keyHere?: number; readonly keyNot?: number; readonly soundHere?: string }
    | { readonly ok: false; readonly why: string };

/** What a file chosen on a page gives: its name, how many bytes it is where that is known before it is read, and its bytes when asked. */
export interface ChosenFile {
    readonly name: string;
    readonly size?: number;
    arrayBuffer(): Promise<ArrayBuffer>;
}

/** The largest file read as a board: a package may hold a board's pictures and its two tracks, and no more is ever needed for one. */
export const BOARD_FILE_MOST = 64 * 1024 * 1024;

const no = (why: string): BoardRead => ({ ok: false, why });
const errorsOf = (issues: readonly { readonly level: string; readonly message: string }[]): string => issues.filter((i) => i.level === 'error').map((i) => i.message).join(' ');
/** What the project's reader calls a file that is no project of See Song's at all (src/project/parse.ts). */
const NOT_OURS: readonly string[] = ['file.not-object', 'file.wrong-app'];
/**
 * The views of a project on which its video is on show, or a step See Song makes one in. On any other the page opens the
 * file on its board (index.tsx, where a project is opened), and so does a project that has a board only.
 */
const VIDEO_ON_SHOW: readonly string[] = ['order-view', 'sync-view', 'result-view'];

/** Where boards are made, said after a refusal so a teacher knows what would work. */
const WHERE = 'A part is a board saved from Create in Rhythm, Pitch or Notation.';

/** The music of the board in a saved file, or why the file gives none. */
export async function readBoard(file: ChosenFile, cards: typeof readCards = readCards): Promise<BoardRead> {
    const name = file.name;
    const tooLarge = `"${name}" is too large to be a board.`;
    // A file that says how large it is is not read into memory to find out.
    if (file.size !== undefined && file.size > BOARD_FILE_MOST) return no(tooLarge);
    let bytes: Uint8Array;
    try {
        bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
        return no(`"${name}" could not be read.`);
    }
    if (bytes.length > BOARD_FILE_MOST) return no(tooLarge);

    let text: string;
    const kind = sniffProjectFile(bytes.subarray(0, 64));
    if (kind === 'package') {
        const read = await readPackage(bytes);
        if (read.ok === false) return no(`"${name}" could not be opened: ${read.problem.message}`);
        text = new TextDecoder('utf-8').decode(read.contents.project);
    } else if (kind === 'json') {
        text = new TextDecoder('utf-8').decode(bytes);
    } else {
        return no(`"${name}" is not a See Song file. ${WHERE}`);
    }

    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return no(`"${name}" is not a See Song file: it may be cut short or damaged. ${WHERE}`);
    }
    const project = migrate(raw);
    if (project.ok === false) {
        // A file of something else says so once, and not in the reader's words as well.
        if (project.issues.some((i) => i.level === 'error' && NOT_OURS.includes(i.code))) return no(`"${name}" is not a See Song project. ${WHERE}`);
        return no(`"${name}" could not be opened as a See Song project. ${errorsOf(project.issues)} ${WHERE}`.replace(/\s+/g, ' ').trim());
    }
    const { model, issues } = project, resource = boardResourceOf(model.resources);
    // A board whose music the project's own reader could not use, and left out, is told so, with why. (Its cards may say
    // what this version cannot read either.)
    const leftOut = issues.filter((i) => i.path?.startsWith('resources')).map((i) => i.message).join(' ');
    if (!resource && leftOut !== '') return no(`"${name}" has no music to bring in. ${leftOut}`.replace(/\s+/g, ' ').trim());
    const set = resource && resource.stave === undefined ? resourceSetFor(resource.set) : undefined;
    const boardOnShow = model.mode === 'board' || !VIDEO_ON_SHOW.includes(model.settings.view ?? '');
    if (boardOnShow && (!resource || set)) {
        const its = await cards(model, resource && set && { music: resource, set });
        if (its.ok === true) return { ...its, file: name };
        if (its.why !== '') return no(`"${name}" was not added. ${its.why}`);
        if (resource) {
            // None of the cards its video was made of is on the board now. It may hold another page's, put on there since:
            // that page plays them by its first choices, and its own button sends them so.
            const others = await cards(model);
            if (others.ok === true) return { ...others, file: name };
            if (others.why !== '') return no(`"${name}" was not added. ${others.why}`);
            return no(`"${name}" has no cards on it, so it has no music to bring in.`);
        }
    }
    if (!resource) return no(`"${name}" is a See Song project with no notes kept in it, so it cannot be a part. ${WHERE}`);
    // On a board of cards every card is a step of the music, and a tile that is none is not played: a picture the teacher
    // added (src/teach/compile-board.ts), or a card taken out of the order in See Song. A tune written on the stave has
    // no such pictures: its tiles are the stave's, some of them steps and some not, and none is counted.
    const played = new Set(model.sequence.map((step) => step.tile));
    const pictures = resource.stave !== undefined ? 0
        : model.pages.reduce((count, page) => count + page.tiles.filter((tile) => tile.picture !== undefined && !played.has(tile.id)).length, 0);
    return { ok: true, resource, file: name, pictures, unread: 0 };
}
