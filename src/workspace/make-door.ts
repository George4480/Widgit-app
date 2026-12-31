// The door between the page and its board makers: what the page lends a maker (src/workspace/make-board.ts, and
// Notation's stave, src/workspace/stave-maker.ts), and what the makers share. Types only, in a file of their own, so
// the two makers can both use them without importing each other.

import type { ProjectDraft } from '../project/draft';
import type { BoardResource } from '../project/resources';
import type { ClearedMark } from '../project/marks';
import type { BoardGrid, BoardKept } from '../geometry/board-grid';
import type { Box } from '../geometry/keep-shape';
import type { SetDoor } from './open-made';
import type { PartHere } from './open-part';

/** What the page lends: the parts of itself a board being made has to go through. */
export interface MakeDoor {
    /** Start the project: one blank page on the Define view, on this grid (the first one if left out). Where a file has been opened already, that is the project. */
    start(grid?: BoardGrid): Promise<void>;
    /** Every page's tiles, as boxes in the page's own pixels. */
    pageTiles(): Box[][];
    currentPage(): number;
    /** The grid the board is on: how many cards go across its page and how many down, and which of its pages run on. */
    grid(): BoardKept;
    /**
     * Put the board on another grid, with the cards already on it laid again in their order (one undo step), and say so.
     * Pages are added where they need more, and one they leave empty goes.
     */
    chooseGrid(grid: BoardGrid): void;
    /**
     * Hear the grid whenever the strip of pages shows the board: a card placed, Undo and Redo, a project that opens.
     * Null where there is none to choose: the tiles of a sheet that was uploaded are parts of its page. `board` tells
     * one board from another: it is another number once another project is open.
     */
    onGrid(listener: (grid: BoardGrid | null, board: number) => void): void;
    /** Hear Undo and Redo, once the board is as they put it back. */
    onPutBack(listener: () => void): void;
    /** Put a picture on a page in a box (one undo step), and show that page. */
    placeTile(page: number, box: Box, picture: HTMLImageElement): void;
    /**
     * Lay a whole board at once, with nothing to undo: each page's pictures in their boxes, in reading order. Pages are
     * added as it needs them, and the first is shown. (A part of a piece, opened on the page it was made on.) A file that
     * was opened before the maker came keeps the page, and nothing is laid.
     */
    lay(pages: readonly (readonly { readonly box: Box; readonly picture: HTMLImageElement }[])[]): Promise<void>;
    /** Replace the pictures on the board, each by the one the map gives for it (keyed by the picture as `tiles` gives it; a picture not in the map stays), as one undo step. */
    repicture(map: ReadonlyMap<string, HTMLImageElement>): void;
    /** The video on show, all that Save would write of it, to be made again in place; undefined where the board is on show. */
    video(): Promise<ProjectDraft | undefined>;
    /** The style (presentation) the video on show is in, where the Result view is showing; undefined elsewhere. A look: none of the work `video` does. */
    shownStyle(): string | undefined;
    /** The board as it is: each page and each tile's box and picture (a data URL), and its id once it has one. To make the video from: a photo chosen from the device is written out afresh each time, which holds the page for about a second. */
    snapshot(): { width: number; height: number; tiles: { id?: string; x: number; y: number; width: number; height: number; picture: string }[] }[];
    /** The same, for whatever only asks which card each picture is: every picture by its address on the page. A card's is its data URL; a picture chosen from the device since the board opened has another kind. Nothing is written out. */
    tiles(): ReturnType<MakeDoor['snapshot']>;
    /** The cues of the project that is open: the tile each is on, by its id, and when it starts and ends, in seconds (0 and 0 for one that is not timed). */
    cues(): { tile: string; start: number; end: number }[];
    /** Say which marks could not go with their cues into a video made again (the note under the app bar). */
    marksCleared(cleared: readonly ClearedMark[]): void;
    /**
     * The page's door for opening a made project; `busy` shows the message, or null to come back to the Define view.
     * `again`: the video on show made again, which opens only while its project is still the one open (a project that
     * opens meanwhile is not replaced by it) and holds back no project chosen meanwhile. Take it as the remaking begins.
     */
    openDoor(again?: boolean): SetDoor;
    /** What a person using a screen reader should hear. */
    say(text: string): void;
    /**
     * What has nothing else to show for it: a refusal, a fault, a card the board keeps. Said as `say` says it, and shown
     * in sight under the strip of pages, over the head of the board, until the next thing is said, or the next press or key.
     * What a press can be seen to do (a card placed) is only said.
     */
    tell(text: string): void;
    /** Saving and exporting wait until `work` settles: the audio being made again after a change on the Result view. */
    holdExports(work: Promise<unknown>): void;
    /**
     * Hear each project that opens: the music a board made from cards was made with (its file's, format 0.2.1), whether
     * its tracks came with it (they are held already), the view it opened on, and whether it is the video on show made
     * again (through `openDoor(true)`). One that opened before the maker was ready to hear is told then.
     */
    onOpened(listener: (opened: { music?: BoardResource; songs: boolean; view: string; again: boolean }) => void): void;
    /**
     * A maker that writes its board on a page of its own (Notation's stave) keeps its own Undo and Redo there: the app
     * bar's buttons and Ctrl+Z take these on the Define view. Returns what to call after each change, so the buttons say
     * whether there is anything to undo or redo.
     */
    ownHistory(history: MakerHistory): () => void;
    /** The music of the board being written, kept with the project as it changes (a project saved before its video is made keeps it); null for none yet. */
    keepMusic(music: BoardResource | null): void;
    /**
     * A part of a piece is open on the page (src/workspace/open-part.ts), called `name` there: the page says so, and its
     * way back is to the piece. `losing` says what leaving now would lose, in the words the page asks with, or null where
     * it would lose nothing. Null for the whole: the page is one for a board of its own again.
     */
    partOpen(part: { readonly name: string; losing(): string | null } | null): void;
    /** Ask before something is done. `then` is called if the answer is yes; after a no, the focus is where it was. */
    ask(question: { readonly title: string; readonly message: string; readonly yes: string }, then: () => void): void;
    /** Whether the page's keys belong to something else just now: a dialog open over the page, or an export running. */
    keysTaken(): boolean;
}

/** A maker's own Undo and Redo (see `MakeDoor.ownHistory`). */
export interface MakerHistory {
    canUndo(): boolean;
    canRedo(): boolean;
    undo(): void;
    redo(): void;
}

/** What the Audio panel tells a maker that makes its board on a page of its own (Notation's stave) rather than from the tray. */
export interface OwnMaker {
    /** A project opened: its music, or null where it has none made from this maker's cards. Where that is no board of this maker's, it keeps nothing of the one before. */
    opened(music: BoardResource | null): void;
}

/** What Notation's stave shares with the other makers: the audio chosen on the Result view, the Audio panel, and a part of a piece that is open on the page. */
export interface MakerShared {
    readonly audio: { tempo: number; sound: string; beat: boolean; countIn: number };
    /** Sets up the Audio panel; returns what to call after changing `audio` here, so the panel shows it (and keeps it). */
    wireAudio(own: OwnMaker): () => void;
    /** `audio` as a board has it. */
    hearAs(music: BoardResource): void;
    /** What the tune being written is called. */
    title(): string;
    /** The part of a piece that is open here, whose tune the stave starts with; null for a tune of the page's own. */
    readonly part: PartHere | null;
    /** What to tell as the page opens (its address says a part is open, and none is); or nothing. */
    readonly says: string;
}

export type MakeResult = { ok: true } | { ok: false; message: string };
