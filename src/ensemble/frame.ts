// A piece of several parts as a frame of its lanes (src/lanes/draw.ts, drawParts): what the page shows beat by beat,
// and what a video of the piece draws at each moment. One place, so that the two cannot differ.
//
// It reaches for no page: the pictures are handed in.

import { partHue, type PartsFrame, type Picture } from '../lanes/draw';
import type { PartsFit } from '../lanes/layout';
import type { Arrangement } from '../music/arrangement';
import { lanesOfPiece, type PieceLine } from '../teach/arrangement';
import type { Section } from '../teach/place';

export interface FrameLook {
    readonly background: string;
    /** A card's picture, once it has loaded. */
    readonly card: (id: string) => Picture | undefined;
    /** A section's picture, for the label of a lane of its cards (Notation's for the stave). */
    readonly icon: (section: Section) => Picture | undefined;
}

/**
 * How a frame's lanes are laid out, for a piece with no bars (lanesOfPiece): a page of a video's line, or a timeline's,
 * which is one line of as many beats as the fit gives.
 */
export const lineOf = (fit?: PartsFit): PieceLine => (fit?.beats === undefined ? 'lanes' : Math.max(1, Math.ceil(fit.beats)));

/**
 * The piece's lanes at `beat` (-1 before its first): each part in its own lane, showing its own music, and where it
 * lies in the piece. `fit` is how the lanes are fitted into the frame: a page of a video where left out, or a timeline.
 */
export function frameOf(arr: Arrangement, beat: number, look: FrameLook, fit?: PartsFit): PartsFrame {
    const piece = lanesOfPiece(arr, lineOf(fit));
    return {
        time: piece.time,
        beats: piece.beats,
        beat,
        lanes: piece.lanes.map((lane, i) => ({
            name: lane.name,
            hue: partHue(i),
            icon: lane.section ? look.icon(lane.section) : undefined,
            content: lane.content,
            beats: lane.beats,
            from: lane.placement.from,
            to: lane.placement.to,
            repeats: lane.placement.repeats,
        })),
        background: look.background,
        card: look.card,
        ...(fit ? { fit } : {}),
    };
}

/**
 * Every card the piece's lanes show, once each: the pictures to load before it is drawn. `fit` is the frame's (frameOf):
 * a timeline and a page of a video cut a held note's syllables in different places, so they do not show the same cards.
 */
export function cardsOfPiece(arr: Arrangement, fit?: PartsFit): string[] {
    const ids = new Set<string>();
    for (const lane of lanesOfPiece(arr, lineOf(fit)).lanes) if (lane.content?.as === 'cards') for (const item of lane.content.items) ids.add(item.card);
    return [...ids];
}
