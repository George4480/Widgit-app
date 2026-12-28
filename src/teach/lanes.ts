// The three-lane video's cards: a tune written on the stave, read as the cards its rhythm and its pitch are shown with.
//
// See Song's lanes (src/lanes/draw.ts) show one tune three ways at once: its rhythm as syllable cards, the stave it was
// written on, and its pitch as bell cards (docs/cohesion.md, stage A). This is the music-to-cards half, from the tune
// the stave holds (src/notation/stave-board.ts) to the cards in beats, one box of the stave a beat.
//
// A rhythm card lasts as long as its syllables say: ta one beat, ta-a two, ta-a-a-a four (CARD_LENGTH). A note longer
// than one card is two cards tied, as the stave ties it over a bar line: three beats is a minim tied to a crotchet, ta-a
// then ta. A bell is one card a note, however long it is held: it shows which note of the scale is sung, in the tune's
// own key, wherever the note lies. A silent beat is one Shh in each lane.
//
// A board of bells is shown in the same lanes (lanesOfBoard), read from the board's own music: its bells are the cards
// the teacher laid down, each for the beats chosen for it, and its rhythm is said as those beats are. It has no bars, so
// a held note is cut only where a line of the lanes ends, as the stave cuts it there.
//
// Pure: no page, and the tune is only read.

import type { PitchEvent } from '../music/pitch';
import { LOWEST_STEP, barEndOf, keyOfTune, partsOf, scalePointOfStep, type StaveKey, type StaveTune } from '../notation/stave-board';
import { BELL_CARDS, noteKey } from './pitch-cards';
import { CARD_LENGTH } from './resource-sets';

/** A card in a lane: the beat it starts on (the stave's first box is beat 0), the beats it lasts, and which card it is. */
export interface LaneItem {
    readonly at: number;
    readonly beats: number;
    /** A card id (src/workspace/card-art.ts): ta, ta-a, ta-a-a-a or shh in the rhythm lane; do to ti, do-high or shh in the bells. */
    readonly card: string;
    /** Tied to the card before it: the same note held on, not sounded again. */
    readonly tied: boolean;
}

/** A tune's cards, lane by lane, and how many beats its music lasts (to the end of its last bar, one box a beat). */
export interface Lanes {
    readonly rhythm: readonly LaneItem[];
    readonly bells: readonly LaneItem[];
    readonly beats: number;
}

/** A beat no note sounds in: the Shh card the Rhythm and Pitch sets already use for a rest (the syllables have none). */
export const REST_CARD = BELL_CARDS.cards.rest.id;

/** The syllable cards a held note is said with, longest first: ta-a-a-a (4 beats), ta-a (2), ta (1). */
const SAID: readonly { readonly card: string; readonly beats: number }[] = [
    ...Object.entries(CARD_LENGTH).map(([card, beats]) => ({ card, beats })),
    { card: 'ta', beats: 1 },
].sort((a, b) => b.beats - a.beats);

/** The cards a stretch of a note within one bar is said with: the longest card that fits, then the rest of it the same way. */
function saidAs(beats: number): { card: string; beats: number }[] {
    const out: { card: string; beats: number }[] = [];
    for (let left = beats; left > 0;) {
        const c = SAID.find((s) => s.beats <= left)!;
        out.push(c);
        left -= c.beats;
    }
    return out;
}

/**
 * The bell for a note on the stave: its scale point in the key (do is scale point 1, in any key). The crowned high do
 * is the do an octave above another do the stave shows; every other do is do.
 */
export function bellOf(step: number, key: StaveKey): string {
    const { degree } = scalePointOfStep(step, key);
    if (degree === 1 && step - 7 >= LOWEST_STEP) return BELL_CARDS.cards['1:1'].id;
    return BELL_CARDS.cards[`${degree}:0`].id;
}

/**
 * The syllable cards of a note struck on beat `at` and held `beats`, cut every `cut` beats of the tune as the stave cuts
 * it (partsOf): each part the longest cards that fit, every card after the first tied on.
 */
export function saidCards(note: { readonly at: number; readonly beats: number }, cut: number): LaneItem[] {
    const out: LaneItem[] = [];
    let at = note.at;
    for (const part of partsOf(note, cut)) {
        for (const c of saidAs(part.beats)) {
            out.push({ at, beats: c.beats, card: c.card, tied: at > note.at });
            at += c.beats;
        }
    }
    return out;
}

/** The cards a tune is shown with, lane by lane, from its first box to the end of its last bar. */
export function lanesOf(tune: StaveTune): Lanes {
    const key = keyOfTune(tune);
    const rhythm: LaneItem[] = [];
    const bells: LaneItem[] = [];
    const rest = (at: number) => {
        rhythm.push({ at, beats: 1, card: REST_CARD, tied: false });
        bells.push({ at, beats: 1, card: REST_CARD, tied: false });
    };
    let b = 0;
    for (const n of tune.notes) {
        for (; b < n.at; b++) rest(b);
        if (n.step === null) {
            for (let j = 0; j < n.beats; j++) rest(n.at + j);
        } else {
            rhythm.push(...saidCards(n, tune.time));
            bells.push({ at: n.at, beats: n.beats, card: bellOf(n.step, key), tied: false });
        }
        b = n.at + n.beats;
    }
    const beats = barEndOf(tune);
    for (; b < beats; b++) rest(b);
    return { rhythm, bells, beats };
}

/**
 * The cards a board of bells is shown with, lane by lane, from its music (a board's events, in order): each bell the
 * card it is on the board, do and the high do as the teacher laid them, for all the beats it is held; its rhythm said
 * as those beats are. A board has no bars: `perLine`, the beats a line of the lanes holds, is where a held note's rhythm
 * is cut and tied, as the stave cuts the note there. It ends with its last card: there is no bar to fill with rests.
 * Null where a note of the music is no bell (a scale point no card is made for), so nothing is shown in its place.
 */
export function lanesOfBoard(events: readonly Pick<PitchEvent, 'degree' | 'octave' | 'beats'>[], perLine: number): Lanes | null {
    const rhythm: LaneItem[] = [];
    const bells: LaneItem[] = [];
    let at = 0;
    for (const e of events) {
        if (e.degree === null) {
            for (let j = 0; j < e.beats; j++) {
                rhythm.push({ at: at + j, beats: 1, card: REST_CARD, tied: false });
                bells.push({ at: at + j, beats: 1, card: REST_CARD, tied: false });
            }
        } else {
            const key = noteKey(e);
            if (!Object.hasOwn(BELL_CARDS.cards, key)) return null;
            rhythm.push(...saidCards({ at, beats: e.beats }, perLine));
            bells.push({ at, beats: e.beats, card: BELL_CARDS.cards[key].id, tied: false });
        }
        at += e.beats;
    }
    return { rhythm, bells, beats: at };
}

/**
 * The card sounding at `beat` (a whole beat: the video lights one box a beat): -1 before the first beat, and the last card
 * from the end of the music on, so the lanes rest on how the tune ends.
 */
export function itemAt(items: readonly LaneItem[], beat: number): number {
    // The last card starting at or before the beat (a lane starts at beat 0, so none before it, nor for NaN).
    let i = -1;
    for (let lo = 0, hi = items.length - 1; lo <= hi;) {
        const mid = (lo + hi) >> 1;
        if (items[mid].at <= beat) { i = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return i;
}

/** Every card a tune's lanes show, each once, in the order first shown: the pictures to have ready before it plays. */
export const cardsOf = (lanes: Lanes): string[] => [...new Set([...lanes.rhythm, ...lanes.bells].map((i) => i.card))];
