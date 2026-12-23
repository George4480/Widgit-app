// Whether See Song's lanes can show a board of bells, and the style a video starts in where they can: worked out without
// a page, so the same answer is given when a board's video is made (compile-board.ts, compile-stave.ts) and when the page
// offers its styles (lanesWay in index.tsx).
//
// The lanes are what the three sections make together: one tune as its rhythm cards, its stave and its bells, lit on the
// same beat (docs/cohesion.md, stage A). Since 23 December 2026 a video starts in them wherever they can show its tune:
// a tune written on the stave, and a board of bells the stave can write. Until then a tune started as its sheet and a
// board on the conveyor, and the lanes were three presses into the Style panel, with nothing on the screen to say they
// were there. Any other board starts as it did: its lanes could not be drawn (a board of rhythm cards has no pitches).

import { beatsPerLine, type LanesStyle } from '../lanes/layout';
import type { PitchDefinition } from '../music/pitch';
import { FREE } from '../notation/stave-board';
import { defaultStyle, sheetModeOf } from '../project';
import type { StyleConfig } from '../types';
import { boardOnStave, type BoardOnStave } from './board-stave';
import { lanesOfBoard, type Lanes } from './lanes';

/** A board of bells as the lanes draw it in a style, or why they cannot: for the Style panel (`why`) and the load report (`clause`). */
export type BoardLanes =
    | { readonly ok: true; readonly read: Extract<BoardOnStave, { ok: true }>; readonly lanes: Lanes }
    | { readonly ok: false; readonly why: string; readonly clause: string };

/**
 * A board of bells in the lanes: the stave must be able to write it (its key one of the stave's: board-stave.ts), and
 * each of its notes must have a bell card.
 */
export function boardLanes(music: Pick<PitchDefinition, 'tonic' | 'events'>, style: LanesStyle): BoardLanes {
    const read = boardOnStave(music, { keyed: true, colours: true });
    if (read.ok === false) return { ok: false, why: `The lanes show the board on the stave. ${read.why}`, clause: 'which show it on the stave, and the stave here does not write its key' };
    const lanes = lanesOfBoard(music.events, beatsPerLine(style, FREE));
    if (!lanes) return { ok: false, why: 'A note of this board has no bell card, so the lanes cannot show it.', clause: 'which have no bell for one of its notes' };
    return { ok: true, read, lanes };
}

/** The style a video starts in where the lanes can show its tune: the app's own, in the three lanes one under another. */
export function lanesStart(): StyleConfig {
    return { ...defaultStyle(), presentationMode: 'lanes', sheetMode: sheetModeOf('lanes') };
}

/**
 * Whether the lanes can show a board of cards, and where they cannot show a board of bells, why not, in the words the
 * Style panel says it in. `set` is the cards the board is made from (a resource set's id): the lanes are for bells, so
 * for any other set, or a board with no pitches, they cannot and there is nothing to say (`why` is empty).
 */
export function boardInLanes(set: string, music: Pick<PitchDefinition, 'tonic' | 'events'> | null): { readonly ok: boolean; readonly why: string } {
    if (set !== 'pitch' || music === null) return { ok: false, why: '' };
    const fits = boardLanes(music, 'lanes');
    return fits.ok === false ? { ok: false, why: fits.why } : { ok: true, why: '' };
}

/**
 * The style a board's video has when it is made again from one that had `carried`. It keeps it, with one exception:
 * a video on the conveyor that is owed the lanes (`owed`: it is there only because the lanes could not show its board,
 * its key being one the stave does not write) goes into them once they can show it. The conveyor is where the app put
 * it, not a style the person chose; a conveyor that was chosen, and any other style, is the person's and is kept.
 */
export function styleAgain(carried: StyleConfig, owed: boolean, canNow: boolean): StyleConfig {
    return owed && canNow && carried.presentationMode === 'conveyor'
        ? { ...carried, presentationMode: 'lanes', sheetMode: sheetModeOf('lanes') }
        : carried;
}
