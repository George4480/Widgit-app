// How a board of cards is heard: what its page's Audio panel has chosen, the first choices of it, and what the music a board
// was saved with says of it. The board's page uses it (make-board.ts), and so does the Ensemble page, which reads a saved
// board as that page would (src/ensemble/board-cards.ts).

import { isKey } from '../music/pitch';
import type { BoardResource } from '../project/resources';
import type { Played } from '../teach/compile-board';
import { DEFAULT_INSTRUMENT, INSTRUMENTS, instrumentFor } from '../teach/instruments';
import { DEFAULT_PITCH_SOUND, PITCH_SOUNDS, pitchSoundFor } from '../teach/pitch-sounds';
import { CARD_NOTES, type ResourceSet } from '../teach/resource-sets';

export interface BoardAudio { tempo: number; instrument: string; sound: string; beat: boolean; countIn: number; tonic: number }

/**
 * The key a board of bells or hand signs is made in: the one last chosen on this device, or C. Do sounds where the key
 * puts it; the cards are the same in any key. (Stave and pitch cards are written pitches: they take no key.)
 */
const KEY_KEPT = 'seesong.make.key';
export function keptKey(): number {
    try { const v = Number(localStorage.getItem(KEY_KEPT)); return isKey(v) ? v : 60; } catch { return 60; }
}
export function keepKey(tonic: number): void {
    try { localStorage.setItem(KEY_KEPT, String(tonic)); } catch { /* private browsing: not kept */ }
}
/** Whether a set's cards are scale points (bells, hand signs), heard in a key, rather than written pitches. */
export const inAKey = (set: ResourceSet) => set.cards.every((c) => Object.hasOwn(CARD_NOTES, c.id));

/** What a board is heard with until anything is chosen for it. */
export const firstChoices = (): BoardAudio => ({ tempo: 80, instrument: DEFAULT_INSTRUMENT, sound: DEFAULT_PITCH_SOUND, beat: true, countIn: 4, tonic: keptKey() });

/**
 * What a board of `set` is heard with, by the music it was saved with. A sound this version does not have is the first
 * choice; a key it does not offer, or that the cards take none of, is the one chosen `now`.
 */
export function audioOf(set: ResourceSet, { definition, sound }: BoardResource, now: BoardAudio): BoardAudio {
    const { tempo, countIn } = definition, first = firstChoices(), held = set.timing === 'held';
    const known = (all: readonly { readonly id: string }[], id: string | undefined) => all.some((one) => one.id === id);
    return {
        tempo, countIn, beat: sound.beat,
        instrument: held ? now.instrument : known(INSTRUMENTS, sound.instrument) ? sound.instrument! : first.instrument,
        sound: !held ? now.sound : known(PITCH_SOUNDS, sound.sound) ? sound.sound! : first.sound,
        tonic: inAKey(set) && 'tonic' in definition && isKey(definition.tonic) ? definition.tonic : now.tonic,
    };
}

/**
 * What `audioOf` could not take from the music as the file has it, for it to be said: whether its key is another here (the
 * file's is one this version does not offer), and the name of its sound here, where the file names one this version does
 * not have. No version of the app has written such a file: one changed by hand, or made by a later version, is one.
 */
export function notAsSaved(set: ResourceSet, { definition, sound }: BoardResource, here: BoardAudio): { readonly key: boolean; readonly sound?: string } {
    const held = set.timing === 'held';
    const said = held ? sound.sound : sound.instrument, is = held ? here.sound : here.instrument;
    const name = (held ? pitchSoundFor(is) : instrumentFor(is))?.name;
    return {
        key: inAKey(set) && 'tonic' in definition && definition.tonic !== undefined && definition.tonic !== here.tonic,
        ...(said !== undefined && said !== is && name !== undefined ? { sound: name } : {}),
    };
}

/** A board of these cards as it is to be played, called `title`. */
export const playedWith = (set: ResourceSet, title: string, { tonic, ...audio }: BoardAudio): Played => ({
    title, area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, ...audio, ...(inAKey(set) ? { tonic } : {}),
});
