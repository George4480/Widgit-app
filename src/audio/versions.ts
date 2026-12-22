// Named versions of one song: the same pictures and cue times, with the singing changed.
//
//   Full            the full track, as its file has it
//   Reduced vocal   the full track and the backing track mixed, so that the singing is quieter
//   Backing only    the backing track, put where the full track is (src/audio/align-apply.ts)
//
// The mix is docs/plan.md's "Voice blend". With the backing track lined up with the full track, and g the gain that
// takes it out of the full track (the alignment check's level estimate, src/audio/align.ts):
//
//     out = v × full + (1 − v) × g × backing            for a level v above 0 and below 1
//
// Where the full track is the backing track with singing over it, g × backing is the full track's instruments. So
// the mix is the instruments exactly as loud as they were, and the singing at v of its level. Full and Backing only
// never pass through the mix: each is its one track, untouched, as it was before there were versions.
//
// The sum only means "the singing, quieter" when the two recordings belong together. `reducedVocal` says whether they
// do, from what the check found in the two tracks held and what the teacher has accepted, and refuses otherwise with
// a reason (`refusalWords`). Nothing is mixed "anyway": two recordings that do not belong together, mixed, are two
// songs at once.
//
// And it only sounds right when the two line up far more closely than a video needs. Two copies of one band a
// thousandth of a second apart, added, cancel each other at 500 Hz and every odd multiple of it: the band sounds
// hollow. A Backing video a thousandth of a second out is nothing anyone can see, which is why the check calls two
// tracks within two thousandths "lined up" and moves nothing. So the mix does not take the Backing video's place for
// the backing track. It puts it where the check measured it, to the sample (`place`), wherever that is the same place
// to within those two thousandths; only where a teacher has put it somewhere else by ear does it stay there.

import { ALIGNED_OFFSET_SEC, CONFIDENCE_MEDIUM, type AlignmentStatus } from './align';
import type { Correction } from './align-apply';

export type VersionKind = 'full' | 'reduced' | 'backing';

/** The versions, in the order they are offered. */
export const VERSION_KINDS: readonly VersionKind[] = ['full', 'reduced', 'backing'];

/**
 * The singing levels the page offers for a Reduced vocal, as shares of the singing's own level: from a twentieth to
 * nineteen twentieths, by twentieths. A version begins at one half, and says so.
 */
export const VOICE_CHOICE = Object.freeze({ min: 0.05, max: 0.95, step: 0.05, start: 0.5 });

/** A level as a whole number of hundredths: 0.35 is 35. */
export const percent = (voice: number): number => Math.round(voice * 100);

/** The gain a level in decibels stands for: 0 dB is 1, and 6 dB is very nearly 2. */
export const gainOf = (levelDb: number): number => Math.pow(10, levelDb / 20);

// ---------------------------------------------------------------- the mix

/** The channel of a track that feeds channel `ch` of the mix: a one-channel track feeds every channel, as it does through two speakers. */
const feeding = (track: readonly ArrayLike<number>[], ch: number): ArrayLike<number> | null =>
    (track.length === 1 ? track[0] : track[ch] ?? null);

const longest = (track: readonly ArrayLike<number>[]): number => track.reduce((most, channel) => Math.max(most, channel.length), 0);

/** How many samples the mix of two tracks has: as many as the longer of them. */
export const mixLength = (full: readonly ArrayLike<number>[], backing: readonly ArrayLike<number>[]): number =>
    Math.max(longest(full), longest(backing));

/**
 * The Reduced vocal's sound: `voice` × full + (1 − `voice`) × `gain` × backing, sample by sample, for `count` samples
 * from `from`. The two tracks are at one sample rate and the backing track is already where the full track is. The
 * mix has as many channels as the track with more, and lasts as long as the longer one: past a track's end there is
 * only the other. Neither track is changed.
 */
export function mix(
    full: readonly ArrayLike<number>[],
    backing: readonly ArrayLike<number>[],
    voice: number,
    gain: number,
    from = 0,
    count = mixLength(full, backing) - from,
): Float32Array[] {
    if (!(voice > 0 && voice < 1)) throw new RangeError('A Reduced vocal has its singing above nothing and below its full level.');
    if (!(gain > 0) || !Number.isFinite(gain)) throw new RangeError('The backing track has no level against the full track.');
    const ofBacking = (1 - voice) * gain;
    const length = Math.max(0, count);
    return Array.from({ length: Math.max(full.length, backing.length) }, (_, ch) => {
        const out = new Float32Array(length);
        const f = feeding(full, ch);
        const b = feeding(backing, ch);
        const fEnd = f ? Math.min(length, f.length - from) : 0;
        const bEnd = b ? Math.min(length, b.length - from) : 0;
        for (let i = 0; i < fEnd; i++) out[i] = voice * f![from + i];
        for (let i = 0; i < bEnd; i++) out[i] += ofBacking * b![from + i];
        return out;
    });
}

// ---------------------------------------------------------------- may the two tracks be mixed?

/** Why a Reduced vocal is refused. */
export type ReducedRefusal =
    /** The project has one track, or none. */
    | 'one-track'
    /** The two tracks have not been compared yet. */
    | 'checking'
    /** The comparison could not be made. */
    | 'unchecked'
    /** They are not the same recording. */
    | 'incompatible'
    /** Part of one is not in the other. */
    | 'partial'
    /** They belong together, but the backing track is not where the full track is, and no correction is accepted. */
    | 'not-lined-up'
    /** The check is not sure they belong together, and no teacher has listened and said that they do. */
    | 'unsure';

/** Every reason, in the order `reducedVocal` asks them. */
export const REDUCED_REFUSALS: readonly ReducedRefusal[] = ['one-track', 'checking', 'unchecked', 'incompatible', 'partial', 'not-lined-up', 'unsure'];

/** What is known of the two tracks a project holds. */
export interface TrackPair {
    /** The project has a full and a backing track of the teacher's own. */
    two: boolean;
    /** How far the comparison of these two tracks has got. */
    phase: 'none' | 'checking' | 'done' | 'failed';
    /** What it found: what it calls the pair, how sure it is, the level, and where it measured the backing track to be. */
    check: { status: AlignmentStatus; confidence: number; levelDb: number; offsetSec: number; driftPpm: number; fullSec: number } | null;
    /**
     * What the project holds for these two tracks, if a teacher (or the check itself, for a project just made) has
     * accepted anything: where the Backing video plays the backing track, and whether a teacher has listened and
     * marked the two as lined up.
     */
    held: (Correction & { checked: boolean }) | null;
}

export type Reduced =
    | {
        ok: true;
        /** The gain on the backing track: g in the sum. */
        gain: number;
        /** Where the backing track is read for the mix. */
        place: Correction;
        /** That place is a teacher's, set by ear, and not where the check measured the track to be. */
        byEar: boolean;
    }
    | { ok: false; why: ReducedRefusal };

const refuse = (why: ReducedRefusal): Reduced => ({ ok: false, why });

/** A change of speed that moves the end of the song by less than this is left out of the mix's place: it is less than a sample. */
export const MIX_SLIDE_SEC = 0.00002;

const millionth = (v: number): number => Math.round(v * 1e6) / 1e6;

/** How far apart two places put the backing track, at the start of the song and at its end: the larger of the two. */
function apart(a: Correction, b: Correction, songSec: number): number {
    const start = a.offsetSec - b.offsetSec;
    return Math.max(Math.abs(start), Math.abs(start + (a.driftPpm - b.driftPpm) / 1e6 * songSec));
}

/**
 * Where the backing track is read for the mix: where the check measured it, if that is where the Backing video plays
 * it to within the two thousandths of a second the check calls lined up; otherwise where the Backing video plays it,
 * which is then a teacher's place, set by ear. A change of speed too small to move the song's end by a sample is
 * left out, and the track is put where it is right half way through: with no change of speed it is moved by whole
 * samples, and every sample of it is as it was.
 */
export function place(check: NonNullable<TrackPair['check']>, held: Correction | null): { place: Correction; byEar: boolean } {
    const played: Correction = held ? { offsetSec: held.offsetSec, driftPpm: held.driftPpm } : { offsetSec: 0, driftPpm: 0 };
    const measured: Correction = { offsetSec: check.offsetSec, driftPpm: check.driftPpm };
    if (apart(measured, played, check.fullSec) > ALIGNED_OFFSET_SEC) return { place: played, byEar: true };
    const slide = measured.driftPpm / 1e6 * check.fullSec;
    if (Math.abs(slide) < MIX_SLIDE_SEC) return { place: { offsetSec: millionth(measured.offsetSec + slide / 2), driftPpm: 0 }, byEar: false };
    return { place: { offsetSec: millionth(measured.offsetSec), driftPpm: Math.round(measured.driftPpm * 1000) / 1000 }, byEar: false };
}

/**
 * Whether a Reduced vocal may be made of two tracks, and if so with what gain on the backing track and where the
 * backing track is read. It may when all of these hold:
 * - the comparison of the two tracks held is done, and calls them one recording (`aligned`, `offset` or `drift`);
 * - they line up as the Backing video plays them: the comparison found them lined up, or a correction is accepted,
 *   or a teacher has listened and marked them as lined up;
 * - the comparison is at least fairly sure (0.5 and over), or a teacher has listened and marked them as lined up.
 * A teacher's mark never makes one recording of two that the comparison calls different, or of one with a part
 * missing.
 */
export function reducedVocal(pair: TrackPair): Reduced {
    if (!pair.two) return refuse('one-track');
    if (pair.phase === 'none' || pair.phase === 'checking') return refuse('checking');
    const check = pair.phase === 'done' ? pair.check : null;
    if (!check || ![check.levelDb, check.offsetSec, check.driftPpm, check.fullSec].every(Number.isFinite)) return refuse('unchecked');
    if (check.status === 'incompatible') return refuse('incompatible');
    if (check.status === 'partial') return refuse('partial');
    const held = pair.held;
    const listened = !!held && held.checked;
    const moved = !!held && (held.offsetSec !== 0 || held.driftPpm !== 0);
    if (check.status !== 'aligned' && !moved && !listened) return refuse('not-lined-up');
    if (!(check.confidence >= CONFIDENCE_MEDIUM) && !listened) return refuse('unsure');
    return { ok: true, gain: gainOf(check.levelDb), ...place(check, held) };
}

// ---------------------------------------------------------------- words

const NAMES: Record<VersionKind, string> = { full: 'Full', reduced: 'Reduced vocal', backing: 'Backing only' };

/** A version's name, as the page says it. */
export const versionName = (kind: VersionKind): string => NAMES[kind];

/**
 * The end of a video's file name, which says which version it is: `_full`, `_backing`, or `_reduced_vocal_35` for a
 * Reduced vocal with the singing at 35 hundredths of its level.
 */
export function fileTag(kind: VersionKind, voice?: number): string {
    if (kind === 'full') return '_full';
    if (kind === 'backing') return '_backing';
    return `_reduced_vocal_${percent(voice ?? Number.NaN)}`;
}

/** Why a Reduced vocal cannot be made, and what would let it be, in plain words. */
export function refusalWords(why: ReducedRefusal): string {
    switch (why) {
        case 'one-track':
            return 'A Reduced vocal mixes the full track with the backing track, and this project has only one of them.';
        case 'checking':
            return 'The two tracks are being compared. A Reduced vocal can be made once that is done.';
        case 'unchecked':
            return 'The two tracks could not be compared, so they cannot be mixed.';
        case 'incompatible':
            return 'The backing track does not sound like the same recording as the full track, so the two cannot be mixed.';
        case 'partial':
            return 'Part of the backing track does not match the full track, so the two cannot be mixed.';
        case 'not-lined-up':
            return 'The backing track does not line up with the full track yet. Line it up first, then make the Reduced vocal.';
        default:
            return 'The check is not sure that these two tracks are the same recording. Listen to them together (Check by ear), '
                + 'and tick that they line up, before they are mixed.';
    }
}

/** A Reduced vocal's level in a sentence: "The singing is at 35% of its level." */
export const voiceWords = (voice: number): string => `The singing is at ${percent(voice)}% of its level.`;

/** Said of a mix whose backing track a teacher put in place by ear. */
export const BY_EAR_WORDS = 'The backing track was lined up by ear, not where the check measured it. '
    + 'Two tracks a little apart sound hollow when they are mixed, so listen before you rely on it.';

/**
 * What the Reduced vocal's panel says: the state of the version in a sentence or two, and a caution where the mix
 * rests on a teacher's ear. `voice` is the level the project holds, or null where no Reduced vocal has been made.
 */
export function panelWords(voice: number | null, reduced: Reduced): { state: string; caution: string } {
    if (reduced.ok === false) {
        const why = refusalWords(reduced.why);
        return {
            state: voice === null ? why : `This project has a Reduced vocal, with the singing at ${percent(voice)}% of its level, but it cannot be made now. ${why}`,
            caution: '',
        };
    }
    if (voice === null) return { state: 'No Reduced vocal has been made for this project yet.', caution: '' };
    return { state: voiceWords(voice), caution: reduced.byEar ? BY_EAR_WORDS : '' };
}
