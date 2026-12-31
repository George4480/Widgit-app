// Whether See Song's lanes can show a board of bells, and the style a video starts in where they can: worked out without
// a page, so the same answer is given when a board's video is made (compile-board.ts, compile-stave.ts) and when the page
// offers its styles (lanesWay in index.tsx).
//
// The lanes are what the three sections make together: one tune as its rhythm cards, its stave and its bells, lit on the
// same beat (docs/cohesion.md, stage A). Since 23 December 2026 a video starts in them wherever they can show its tune:
// a tune written on the stave, and a board of bells the stave can write. Until then a tune started as its sheet and a
// board on the conveyor, and the lanes were three presses into the Style panel, with nothing on the screen to say they
// were there. Any other board starts as it did: its lanes could not be drawn (a board of rhythm cards has no pitches).

import { beatsPerLine, isLanesStyle, type LanesStyle } from '../lanes/layout';
import type { PitchDefinition } from '../music/pitch';
import { FREE } from '../notation/stave-board';
import { defaultStyle, sheetModeOf } from '../project/defaults';
import type { StyleConfig } from '../types';
import { boardOnStave, type BoardOnStave } from './board-stave';
import { lanesOfBoard, type Lanes } from './lanes';

/** A board of bells as the lanes draw it in a style, or why they cannot: for the Style panel (`why`) and the load report (`clause`). */
export type BoardLanes =
    | { readonly ok: true; readonly read: Extract<BoardOnStave, { ok: true }>; readonly lanes: Lanes }
    | { readonly ok: false; readonly why: string; readonly clause: string };

/**
 * A board of bells in the lanes: the stave must be able to write it (its key one of the stave's: board-stave.ts), and
 * each of its notes must have a bell card. The stave has no pitch names there: its bells are right under it, and do is
 * the first note of the board's key, never the pitch it stands under. Lanes grid names the key.
 */
export function boardLanes(music: Pick<PitchDefinition, 'tonic' | 'events'>, style: LanesStyle): BoardLanes {
    const read = boardOnStave(music, { keyed: true, colours: true, names: false });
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
 * a video on the conveyor that is owed the lanes goes back into them once they can show it. `owed` is the lanes style
 * it is owed: the one it was in, or would have started in, when a key the stave does not write put it on the conveyor
 * (false: none). So Lanes grid comes back as Lanes grid. The conveyor is where the app put it, not a style the person
 * chose. A conveyor that was chosen, and any other style, is the person's and is kept; and so is a conveyor a round
 * or a canon has been set up on, which the lanes do not draw: it would be gone from the video without a word.
 */
export function styleAgain(carried: StyleConfig, owed: LanesStyle | false, canNow: boolean): StyleConfig {
    const theirs = carried.presentationMode !== 'conveyor' || carried.roundEnabled || carried.canonEnabled;
    return owed && canNow && !theirs ? { ...carried, presentationMode: owed, sheetMode: sheetModeOf(owed) } : carried;
}

/** What a board's video is owed of the lanes once it is made (`owed`: a lanes style, or false), and what its making did to them. */
export interface LanesBook {
    readonly owed: LanesStyle | false;
    /** The video was taken out of the lanes ("went"), put back into them ("came"), or neither. */
    readonly did: 'went' | 'came' | '';
}

/**
 * The lanes' book for a board's video as it has just been made. A video is owed the lanes only while they cannot show
 * its board: the app put it on the conveyor for want of them, and puts it back when it can (styleAgain).
 *
 * `owed`: what the video it was made again from was owed. `carried`: that video's style (undefined: a video first
 * made, or one made with no style carried, which starts afresh either way). `lanes`: whether the lanes can show the
 * board now, and why not (`why` is empty where they are not for the board at all). `shown`: the style the video made
 * is in on the page.
 *
 *   - First made: owed Lanes where there is a reason they cannot show it; nothing is said.
 *   - In a lanes style before: where they can no longer show it, it went, and is owed the style it was in.
 *   - On the conveyor, owed them: where it is in them now, it came. Where they could show it and it is on the conveyor
 *     still, the conveyor is the person's (a round or a canon is set up on it) and it is owed nothing more: it would
 *     otherwise jump into the lanes at some later change, once the round was switched off. Where they still cannot
 *     show it, it is owed what it was.
 *   - Any other style carried was chosen: nothing is owed.
 */
export function lanesBook(
    owed: LanesStyle | false, carried: Pick<StyleConfig, 'presentationMode'> | undefined,
    lanes: { readonly ok: boolean; readonly why: string }, shown: string | undefined,
): LanesBook {
    if (!carried) return { owed: lanes.why !== '' ? 'lanes' : false, did: '' };
    const was = carried.presentationMode;
    if (isLanesStyle(was)) return lanes.ok ? { owed: false, did: '' } : { owed: was, did: 'went' };
    if (!owed || was !== 'conveyor') return { owed: false, did: '' };
    if (isLanesStyle(shown)) return { owed: false, did: 'came' };
    return { owed: lanes.ok ? false : owed, did: '' };
}
