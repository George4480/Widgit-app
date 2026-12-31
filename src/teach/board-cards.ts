// Which card each tile of a board is. A tile is a picture and nothing more, so it is the card its picture is, which
// whoever holds the pictures can say (src/workspace/card-pictures.ts); and where that is none, a photo in a card's place
// say, it is the one that the video made of the board plays there. The board's page asks it (src/workspace/make-board.ts),
// and so does the Ensemble page of a board saved as a file (src/ensemble/board-cards.ts).
// Pure: no page.

import type { BoardResource } from '../project/resources';
import { NEAR } from './compile-again';
import { scheduleOf } from './compile-board';
import { cardOfEvent, type ResourceSet } from './resource-sets';

/** A card on a board, and how many beats it is held where its set's cards are held. */
export interface HeldCard { readonly card: string; readonly beats?: number }
/** What a video plays, by the tile's id: the card a tile is whose picture looks like none (`as`); and the tiles that have a cue of which that could not be told (`untold`). */
export interface PlayedOn { readonly as: ReadonlyMap<string, HeldCard>; readonly untold: ReadonlySet<string> }
/** A step of a video: the tile it shows, by its id, and from when to when. */
export interface Cue { readonly tile: string; readonly start: number; readonly end: number }

/**
 * The card that each tile of a project plays, from the music it was made with (`music`): a cue that starts as one of its
 * notes does is that note's. So it is known of a card whose length cannot be read, and of one that has been given another
 * picture. A cue moved in See Song, or tapped again by hand, starts with none of them. While there are as many cues as
 * notes, and none is on the note of another, they are the notes in their order. Otherwise nothing says which it is; and
 * where a note is left that no cue plays, it may have been that one's.
 */
export function playedOn(all: readonly Cue[], set: ResourceSet, music: BoardResource): PlayedOn {
    const { events } = scheduleOf(music), cues = all.filter((cue) => cue.end > cue.start), as = new Map<string, HeldCard>(), untold = new Set<string>();
    const onNote = cues.map(({ start }) => events.findIndex((e) => Math.abs(e.start - start) < NEAR));
    const inOrder = cues.length === events.length && onNote.every((note, i) => note < 0 || note === i);
    const left = !inOrder && events.some((_, i) => !onNote.includes(i));
    cues.forEach(({ tile }, i) => {
        const event = music.definition.events[inOrder ? i : onNote[i]], card = event && cardOfEvent(set, event);
        if (card === undefined) { if (left) untold.add(tile); }
        else if (!as.has(tile)) as.set(tile, { card, ...(set.timing === 'held' ? { beats: event.beats } : {}) });
    });
    return { as, untold };
}

/**
 * A tile as the compiler takes it: the card it is, and how long it is held, where it is one of the set's cards. `known`
 * says which card a picture is, if it is one.
 */
export function withCard<T extends { readonly id?: string; readonly picture?: string }>(
    tile: T, set: ResourceSet, known: (picture: string) => HeldCard | undefined, played: PlayedOn['as'],
): T & { card?: string; beats?: number } {
    const is = (tile.picture === undefined ? undefined : known(tile.picture)) ?? played.get(tile.id ?? '');
    return is && set.cards.some((c) => c.id === is.card) ? { ...tile, card: is.card, ...(is.beats === undefined ? {} : { beats: is.beats }) } : tile;
}
