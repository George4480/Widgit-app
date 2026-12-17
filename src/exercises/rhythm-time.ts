// When the sounds of a rhythm fall, and how a pupil's taps match them. Used by the tapping activities: Keep the beat,
// Tap the rhythm and Echo it back.
//
// Times here are in beats from the start of what is to be tapped (the first beat after the count-in, or of the pupil's
// turn in an echo), so the same rules hold at any tempo. A tap is matched to the sound it is nearest, if it is near
// enough; a sound with no tap is missed and a tap with no sound is extra. A long note (ta-a, ta-a-a-a) is pressed and
// held: let go too soon and it is short.
//
// The owner's rule for how near is near enough: a tap 90% accurate or better (within a tenth of a beat either side) is
// on the beat, green, for full points; a tap further off, but nearer this sound than any other, is early or late, amber,
// for half the points.
//
// Pure: no page, no sound, no clock.

import { CARD_BEATS, CARD_LENGTH } from '../teach/resource-sets';

/** How many beats a rhythm card lasts: ta-a 2, ta-a-a-a 4, any other 1. */
export const beatsOf = (id: string): number => (Object.hasOwn(CARD_LENGTH, id) ? CARD_LENGTH[id] : 1);

/** A sound to be made: when it starts and how long it lasts (to the next sound, or the end of its card), in beats. */
export interface Sound {
    readonly at: number;
    readonly length: number;
    /** Which card of the pattern it belongs to. */
    readonly card: number;
    /** A long note, to be held (ta-a, ta-a-a-a). */
    readonly held: boolean;
}

/** The sounds of a pattern of cards, where each card starts, and how many beats it lasts in all. */
export function soundsOf(cards: readonly string[]): { sounds: Sound[]; cardStarts: number[]; beats: number } {
    const sounds: Sound[] = [];
    const cardStarts: number[] = [];
    let at = 0;
    cards.forEach((id, card) => {
        cardStarts.push(at);
        const length = beatsOf(id);
        const onsets = (CARD_BEATS[id] ?? []).map(([n, d]) => n / d);
        onsets.forEach((o, k) => sounds.push({ at: at + o, length: (k + 1 < onsets.length ? onsets[k + 1] : length) - o, card, held: length > 1 }));
        at += length;
    });
    return { sounds, cardStarts, beats: at };
}

/** A steady beat to tap: one sound on each of `beats` beats. */
export const beatSounds = (beats: number): Sound[] => Array.from({ length: beats }, (_, b) => ({ at: b, length: 1, card: b, held: false }));

/** A tap: when it went down and, where it is known, when it came up, in beats (already corrected for the device's delay). */
export interface Tap {
    readonly at: number;
    readonly up?: number;
}

export type Mark = 'on-time' | 'early' | 'late' | 'short' | 'missed';

/**
 * How near a tap must be, in beats: on the beat within `onTime`, counted as early or late within `near` (and never more
 * than half way to the sound before or after, so no tap can count for two).
 */
export interface Windows {
    readonly onTime: number;
    readonly near: number;
}
/** The owner's rule: on the beat within a tenth of a beat either side (90% accurate); early or late up to half a beat. */
export const WINDOW: Windows = { onTime: 0.1, near: 0.5 };

/** Points for each sound, by how it was tapped: full on the beat, half early, late or not held; an extra tap takes off `EXTRA_COST`. */
export const POINTS: Readonly<Record<Mark, number>> = { 'on-time': 100, early: 50, late: 50, short: 50, missed: 0 };
export const EXTRA_COST = 25;
/** A long note let go before this share of its length is short. */
export const HOLD_SHARE = 0.6;

export interface Judged {
    /** One for each sound, in order. */
    readonly marks: Mark[];
    /** How far each sound's tap was from it, in beats (negative: early), or null where it was missed. */
    readonly errors: (number | null)[];
    /** Taps that were near no sound. */
    readonly extra: number;
    readonly points: number;
    /** Every sound tapped (on time, early or late), every long note held, and at most one extra tap. */
    readonly right: boolean;
}

/**
 * Match taps to sounds and say how each sound went. Each sound looks for the nearest tap within its reach: the `near`
 * window, but never more than half way to the sound before or after it, so no tap can count for two sounds. Taps before
 * the first sound's reach (during the count-in) and well after the last sound are not counted at all.
 */
export function judge(sounds: readonly Sound[], taps: readonly Tap[], windows: Windows): Judged {
    if (sounds.length === 0) return { marks: [], errors: [], extra: 0, points: 0, right: true };
    const reachOf = (i: number) => {
        const before = i > 0 ? sounds[i].at - sounds[i - 1].at : Infinity;
        const after = i + 1 < sounds.length ? sounds[i + 1].at - sounds[i].at : Infinity;
        return Math.min(windows.near, before / 2, after / 2);
    };
    const last = sounds[sounds.length - 1];
    const from = sounds[0].at - reachOf(0), to = last.at + Math.max(last.length, reachOf(sounds.length - 1)) + 0.25;
    const counted = [...taps].filter((t) => t.at >= from && t.at <= to).sort((a, b) => a.at - b.at);
    const marks: Mark[] = [];
    const errors: (number | null)[] = [];
    let next = 0, extra = 0;
    sounds.forEach((sound, i) => {
        const reach = reachOf(i);
        let best = -1;
        for (let k = next; k < counted.length && counted[k].at <= sound.at + reach; k++) {
            if (counted[k].at < sound.at - reach) continue;
            if (best < 0 || Math.abs(counted[k].at - sound.at) < Math.abs(counted[best].at - sound.at)) best = k;
        }
        if (best < 0) { marks.push('missed'); errors.push(null); return; }
        extra += best - next;
        next = best + 1;
        const tap = counted[best];
        const error = tap.at - sound.at;
        errors.push(error);
        let mark: Mark = Math.abs(error) <= Math.min(windows.onTime, reach) ? 'on-time' : error < 0 ? 'early' : 'late';
        if (sound.held && tap.up !== undefined && tap.up - tap.at < HOLD_SHARE * sound.length && mark === 'on-time') mark = 'short';
        marks.push(mark);
    });
    extra += counted.length - next;
    const points = Math.max(0, marks.reduce((sum, m) => sum + POINTS[m], 0) - EXTRA_COST * extra);
    // A long note let go too soon still scores, but the round is not right yet: holding it is what the card asks.
    return { marks, errors, extra, points, right: !marks.includes('missed') && !marks.includes('short') && extra <= 1 };
}

/** The most a take can score: 100 for each sound. */
export const mostOf = (sounds: readonly Sound[]): number => 100 * sounds.length;

/**
 * The device's delay, from taps made along with clicks (both in milliseconds on the same clock): the middle of the
 * differences between each click and the tap nearest it, leaving out the first two clicks (settling in) and any tap more
 * than a quarter of a second off. Null if fewer than four taps were close enough to tell.
 */
export function delayFrom(clicks: readonly number[], taps: readonly number[]): number | null {
    const diffs: number[] = [];
    for (const click of clicks.slice(2)) {
        let nearest: number | null = null;
        for (const t of taps) if (nearest === null || Math.abs(t - click) < Math.abs(nearest - click)) nearest = t;
        if (nearest !== null && Math.abs(nearest - click) <= 250) diffs.push(nearest - click);
    }
    if (diffs.length < 4) return null;
    diffs.sort((a, b) => a - b);
    const mid = diffs.length / 2;
    return Math.round(diffs.length % 2 ? diffs[Math.floor(mid)] : (diffs[mid - 1] + diffs[mid]) / 2);
}

/** What a take's marks say, in a line: how many on time, which way the rest leaned, what was missed or extra. */
export function takeSummary(judged: Judged): string {
    const count = (m: Mark) => judged.marks.filter((x) => x === m).length;
    const [onTime, early, late, short, missed] = (['on-time', 'early', 'late', 'short', 'missed'] as Mark[]).map(count);
    const parts = [`${onTime} of ${judged.marks.length} on time`];
    if (early + late > 0) parts.push(early > late ? 'a little early' : late > early ? 'a little late' : 'some early, some late');
    if (short) parts.push(`hold the long ${short === 1 ? 'note' : 'notes'} longer`);
    if (missed) parts.push(`${missed} missed`);
    if (judged.extra) parts.push(`${judged.extra} extra ${judged.extra === 1 ? 'tap' : 'taps'}`);
    return `${judged.right ? 'Yes! ' : ''}${parts.join(' · ')} · +${judged.points}`;
}
