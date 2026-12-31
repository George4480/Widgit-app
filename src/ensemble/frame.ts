// A piece of several parts as a frame of its lanes (src/lanes/draw.ts, drawParts): what the page shows beat by beat,
// and what a video of the piece draws at each moment. One place, so that the two cannot differ.
//
// It reaches for no page: the pictures are handed in.

import { partHue, type PartsFrame, type Picture } from '../lanes/draw';
import type { PartsFit } from '../lanes/layout';
import type { Arrangement } from '../music/arrangement';
import { lanesOfPiece, type PartLane, type PieceLine } from '../teach/arrangement';
import type { Section } from '../teach/place';
import { CARD_FILES } from '../workspace/card-art';

export interface FrameLook {
    readonly background: string;
    /** A card's picture, once it has loaded. */
    readonly card: (id: string) => Picture | undefined;
    /** A section's logo, for the head of a lane that has no cards (Notation's for the stave). */
    readonly icon: (section: Section) => Picture | undefined;
}

/**
 * What is pictured at a lane's head, on the page and in a video: the first card its part has, or its section's logo where
 * it has none to show, as on a stave.
 */
export const headPictureOf = ({ card, section }: PartLane): { readonly card: string } | { readonly section: Section } | null => (
    card !== null && Object.hasOwn(CARD_FILES, card) ? { card } : section ? { section } : null);

const headOf = (lane: PartLane, look: FrameLook): { readonly picture: Picture | undefined; readonly logo: boolean } => {
    const of = headPictureOf(lane);
    if (of === null) return { picture: undefined, logo: true };
    return 'card' in of ? { picture: look.card(of.card), logo: false } : { picture: look.icon(of.section), logo: true };
};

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
            head: headOf(lane, look),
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
 * Every card the piece's lanes show, at their heads too, once each: the pictures to load before it is drawn. `fit` is the
 * frame's (frameOf): a timeline and a page of a video cut a held note's syllables in different places, so they do not show
 * the same cards. `only` is the place of the one lane that is drawn, where one is.
 */
export function cardsOfPiece(arr: Arrangement, fit?: PartsFit, only?: number): string[] {
    const ids = new Set<string>();
    lanesOfPiece(arr, lineOf(fit)).lanes.forEach((lane, i) => {
        if (only !== undefined && i !== only) return;
        const head = headPictureOf(lane);
        if (head && 'card' in head) ids.add(head.card);
        if (lane.content?.as === 'cards') for (const item of lane.content.items) ids.add(item.card);
    });
    return [...ids];
}
