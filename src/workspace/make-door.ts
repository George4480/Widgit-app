// The door between the page and its board makers: what the page lends a maker (src/workspace/make-board.ts, and
// Notation's stave, src/workspace/stave-maker.ts), and what the makers share. Types only, in a file of their own, so
// the two makers can both use them without importing each other.

import type { BoardResource } from '../project/resources';
import type { ClearedMark } from '../project/marks';
import type { BoardGrid, BoardKept } from '../geometry/board-grid';
import type { Box } from '../geometry/keep-shape';
import type { BoardInput, BoardMarks } from '../teach/compile-board';
import type { SetDoor } from './open-made';

/** What the page lends: the parts of itself a board being made has to go through. */
export interface MakeDoor {
    /** Start the project: one blank page on the Define view, on this grid (the first one if left out). */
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
    /** Put a picture on a page in a box (one undo step), and show that page. */
    placeTile(page: number, box: Box, picture: HTMLImageElement): void;
    /** Replace the pictures on the board, each by the one the map gives for it (keyed by the picture as a data URL; a picture not in the map stays), as one undo step. */
    repicture(map: ReadonlyMap<string, HTMLImageElement>): void;
    /** The project's own settings now (its style, grid, timing correction), for a board made again from the Result view; undefined where the Result view is not showing. */
    settings(): Promise<BoardInput['settings'] | undefined>;
    /** The style (presentation) the video on show is in, where the Result view is showing; undefined elsewhere. A look: none of the work `settings` does. */
    shownStyle(): string | undefined;
    /** The board as it is: each page and each tile's box and picture (a data URL). */
    snapshot(): { width: number; height: number; tiles: { x: number; y: number; width: number; height: number; picture: string }[] }[];
    /**
     * The round loop and the canon's marks on the video now, and the tile of `snapshot()` at each place they name: for a
     * board made again from the Result view, whose marks go with their cards into the video made again.
     */
    marks(): BoardMarks;
    /** Say which marks could not go with their cards into a video made again (the note under the app bar). */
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
     * again (through `openDoor(true)`).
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

/**
 * What the Audio panel asks of a maker that makes its board on a page of its own (Notation's stave) rather than from the
 * tray: to make the video on show again with the audio as it is now, and whether a project that opened is one of its own.
 */
export interface OwnMaker {
    /** Make the video on show again with the audio chosen now; false where it could not be made. */
    again(): Promise<boolean>;
    /**
     * A project opened: its music, or null where it has none made from this maker's cards. True where it is this maker's
     * board (it then makes its video again itself); otherwise the maker keeps nothing of the board before it.
     */
    opened(music: BoardResource | null): boolean;
}

/** What Notation's stave shares with the other makers: the audio chosen on the Result view, and the Audio panel. */
export interface MakerShared {
    readonly audio: { tempo: number; sound: string; beat: boolean; countIn: number };
    /** Sets up the Audio panel; returns what to call after changing `audio` here, so the panel shows it (and keeps it). */
    wireAudio(own: OwnMaker): () => void;
}

export type MakeResult = { ok: true } | { ok: false; message: string };
