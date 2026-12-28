// Reading a board a teacher saved in Rhythm, Pitch or Notation, to bring its music into a piece as a part.
//
// A board is saved as a project: a JSON file (Save) or a package with its pictures and sounds (Save all). Either is read
// here with the project's own readers (src/project), as See Song reads it, and only the music the board was made with is
// taken (`resources`, format 0.2.1). The file is read and never written: a part is a copy of what was in it.
//
// It reaches for no page: it is given a file's name and its bytes.

import { boardResourceOf, migrate, readPackage, sniffProjectFile, type BoardResource } from '../project';

export type BoardRead =
    | { readonly ok: true; readonly resource: BoardResource; readonly file: string }
    | { readonly ok: false; readonly why: string };

/** What a file chosen on a page gives: its name, and its bytes when asked. */
export interface ChosenFile {
    readonly name: string;
    arrayBuffer(): Promise<ArrayBuffer>;
}

/** The largest file read as a board: a package may hold a board's pictures and its two tracks, and no more is ever needed for one. */
export const BOARD_FILE_MOST = 64 * 1024 * 1024;

const no = (why: string): BoardRead => ({ ok: false, why });
const errorsOf = (issues: readonly { readonly level: string; readonly message: string }[]): string => issues.filter((i) => i.level === 'error').map((i) => i.message).join(' ');

/** Where boards are made, said after a refusal so a teacher knows what would work. */
const WHERE = 'A part is a board saved from Create in Rhythm, Pitch or Notation.';

/** The music of the board in a saved file, or why the file gives none. */
export async function readBoard(file: ChosenFile): Promise<BoardRead> {
    const name = file.name;
    let bytes: Uint8Array;
    try {
        bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
        return no(`"${name}" could not be read.`);
    }
    if (bytes.length > BOARD_FILE_MOST) return no(`"${name}" is too large to be a board.`);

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
    if (project.ok === false) return no(`"${name}" could not be opened as a See Song project. ${errorsOf(project.issues)} ${WHERE}`.replace(/\s+/g, ' ').trim());
    const resource = boardResourceOf(project.model.resources);
    if (!resource) return no(`"${name}" is a See Song project, but not a board made from cards or a tune written on the stave, so it has no music to bring in. ${WHERE}`);
    return { ok: true, resource, file: name };
}
