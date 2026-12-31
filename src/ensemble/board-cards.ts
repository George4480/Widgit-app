// The music of a board of cards as it lies in a saved file: what its own page sends when Ensemble is pressed there
// (src/workspace/make-board.ts, boardNow), worked out in the same way from the same pictures.
//
// A file has music only where a video was made of its board, and it is the video's: a card put on or taken off since is
// not in it, and a board saved before its video has none. (Read by that music, the first came into a piece as it had been,
// with nothing said, and the second was refused as no board at all.) Which card a picture is, no file says. So the pictures
// are put beside the cards, which are fetched for it (src/workspace/card-pictures.ts).

import type { ProjectModel } from '../project/model';
import type { BoardResource } from '../project/resources';
import { playedOn, withCard, type PlayedOn } from '../teach/board-cards';
import { BoardError, musicOfBoard } from '../teach/compile-board';
import type { ResourceSet } from '../teach/resource-sets';
import { audioOf, firstChoices, inAKey, notAsSaved, playedWith } from '../workspace/board-audio';
import { cardOfPicture, learnByLook, likelySets } from '../workspace/card-pictures';

export type CardsRead =
    /**
     * `pictures`: how many of its pictures are no card. `unread`: how many are a card, but for how long it is held could not
     * be read. None of them is in the music. `keyHere`: the key its cards are heard in, where the file does not say it.
     * `keyNot`: the same, where the file says a key that this version does not offer. `soundHere`: the name of the sound
     * they are heard with, where the file names one that this version does not have.
     */
    | { readonly ok: true; readonly resource: BoardResource; readonly pictures: number; readonly unread: number; readonly keyHere?: number; readonly keyNot?: number; readonly soundHere?: string }
    /** Why there is no music; '' where nothing on the board is a card. */
    | { readonly ok: false; readonly why: string };

/**
 * The set a board's pictures are cards of, if they are; those of them that are a card whose length could not be read; whether
 * some card could not be fetched, to be put beside what is none of the others; how many pictures are still none of the cards
 * they have been put beside; and whether the lengths were read in the app's own letters.
 */
interface Beside { readonly set?: ResourceSet; readonly unread: ReadonlySet<string>; readonly unsure: boolean; readonly left: number; readonly lettered: boolean }

async function besideSet(set: ResourceSet, pictures: readonly string[]): Promise<Beside> {
    const { unread, unsure, others, lettered } = await learnByLook(set, pictures, false);
    return { set, unread, unsure: unsure.size > 0, left: others.size, lettered };
}
/**
 * The same for a board that does not say which set's cards are on it: the set that most of its pictures are cards of, and of
 * two with as many the likelier. The sets are gone through, the likeliest first, until every picture is one of a set's
 * cards: a board of one set's cards costs one set's pictures, as it did, also where the lengths on them could not be read
 * (such a card is its set's, and is not known the next time it is looked at). A set that could not be checked ends it.
 * What is still unknown may be its cards; and where every request fails after some seconds, each further set would take
 * as long again.
 */
async function besideAll(pictures: readonly string[]): Promise<Beside> {
    let best: Beside | undefined, most = 0;
    for (const set of await likelySets(pictures)) {
        const its = await besideSet(set, pictures);
        if (its.unsure) return { unread: new Set(), unsure: true, left: its.left, lettered: its.lettered };
        const cards = pictures.filter((src) => its.unread.has(src) || set.cards.some(({ id }) => id === cardOfPicture(src)?.card)).length;
        if (cards > most) { best = its; most = cards; }
        if (its.left === 0) break;
    }
    return best ?? { unread: new Set(), unsure: false, left: 0, lettered: true };
}

/**
 * The music of the board on show in a project. `of`: the music of the video that was made of it, with the set its cards are
 * of. The board is played as that video was; a board that has had none is played as its page would play it, by the first
 * choices of the Audio panel there.
 */
export async function readCards({ pages, sequence }: ProjectModel, of?: { readonly music: BoardResource; readonly set: ResourceSet }): Promise<CardsRead> {
    const pictures = pages.flatMap((page) => page.tiles.flatMap(({ picture }) => picture ?? []));
    const { set, unread, unsure, lettered } = await (of ? besideSet(of.set, pictures) : besideAll(pictures));
    // Without them there is no telling what is on the board, and the music it has may be another: it is not taken for this.
    if (unsure) return { ok: false, why: 'Its cards could not be checked. Check the connection and add it again.' };
    if (!set) return { ok: false, why: '' };

    const cues = sequence.map(({ tile, timing }) => ({ tile, start: timing?.start ?? 0, end: timing?.end ?? 0 }));
    const played: PlayedOn['as'] = of ? playedOn(cues, set, of.music).as : new Map();
    const read = pages.map((page) => ({ tiles: page.tiles.map((tile) => withCard(tile, set, cardOfPicture, played)) }));
    const silent = read.flatMap(({ tiles }) => tiles.flatMap((tile) => (tile.card === undefined ? tile.picture ?? [] : [])));
    const lengths = silent.filter((src) => unread.has(src)).length;
    // A length is read by the app's letters. Where they did not come, the board is not taken with its long notes left out:
    // it is the connection, and the same file comes in whole once that is back.
    if (lengths > 0 && !lettered) return { ok: false, why: 'How long its cards are held could not be read. Check the connection and add it again.' };
    if (silent.length === pictures.length) return { ok: false, why: lengths > 0 ? 'How long its cards are held could not be read.' : '' };
    const first = firstChoices(), heard = of ? audioOf(set, of.music, first) : first;
    try {
        const resource = musicOfBoard(read, playedWith(set, set.boardTitle, heard));
        // What the file says and this version cannot do is said, as a key the file does not say is.
        const other = of ? notAsSaved(set, of.music, heard) : undefined;
        return {
            ok: true, resource, pictures: silent.length - lengths, unread: lengths,
            ...(!of && inAKey(set) ? { keyHere: first.tonic } : {}),
            ...(other?.key ? { keyNot: heard.tonic } : {}),
            ...(other?.sound !== undefined ? { soundHere: other.sound } : {}),
        };
    } catch (error) {
        if (error instanceof BoardError) return { ok: false, why: error.message };
        throw error;
    }
}
