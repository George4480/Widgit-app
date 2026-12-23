// What the alignment check found, and what a correction does, in words a teacher reads. Pure: the panel shows these
// (src/ui/align-panel.ts), and a unit test reads every one of them.
//
// The words never say more than the check knows: a result it is not sure of is said to be unsure, and what is never
// applied by itself is said to be left alone.

import { adviceFor, type AlignmentCheck, type AlignmentRange } from './align';
import type { Correction } from './align-apply';

/** A length of time as a person says it: "8 ms", "350 ms", "1.25 s". Under ten milliseconds it has one decimal place. */
export function howLong(sec: number): string {
    const ms = Math.abs(sec) * 1000;
    if (ms >= 999.5) return `${Number((ms / 1000).toFixed(2))} s`;
    return `${Number(ms.toFixed(ms >= 9.95 ? 0 : 1))} ms`;
}

/** A correction's offset as the panel shows it while it is being set: in milliseconds, to the hundredth, with nothing rounded away. */
export function exactMs(sec: number): string {
    return `${Number((Math.abs(sec) * 1000).toFixed(2))} ms`;
}

/** A place in the song as a player shows it: "0:12", "3:05". */
export function clock(sec: number): string {
    const whole = Math.max(0, Math.round(sec));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A change of speed, as a share: 300 parts in a million is "0.03%". Under a hundredth of a percent it is said in parts in a million. */
export function speedShare(ppm: number): string {
    const parts = Math.abs(ppm);
    return parts >= 100 ? `${Number((parts / 10000).toFixed(3))}%` : `${Number(parts.toFixed(1))} parts in a million`;
}

/** The correction the check's own result gives, or null where its result is not one to apply (or there is nothing to apply). */
export function autoCorrection(check: AlignmentCheck): Correction | null {
    const advice = adviceFor(check);
    if (advice !== 'apply' && advice !== 'suggest') return null;
    // To a hundredth of a millisecond and a tenth of a part in a million: finer than the check can measure.
    const offsetSec = Math.round(check.offsetSec * 1e5) / 1e5;
    // A pair the check calls a plain offset is moved and not re-timed, so every one of its samples is kept.
    const driftPpm = check.status === 'drift' ? Math.round(check.driftPpm * 10) / 10 : 0;
    return { offsetSec, driftPpm };
}

/**
 * The correction the check applies by itself, to a project just made: its own result, and only where it is sure of it
 * (docs/plan.md: a confidence of 0.8 and over). A result it is only fairly sure of is offered, and the teacher decides.
 */
export function sureCorrection(check: AlignmentCheck): Correction | null {
    return adviceFor(check) === 'apply' ? autoCorrection(check) : null;
}

const behind = (sec: number): string => (Math.abs(sec) <= 0.002 ? 'in step' : `${howLong(sec)} ${sec > 0 ? 'behind' : 'ahead'}`);

/** What the check found, in a sentence or two. */
export function resultWords(check: AlignmentCheck): string {
    switch (check.status) {
        case 'aligned':
            return 'The backing track lines up with the full track.';
        case 'offset':
            return `The backing track is ${howLong(check.offsetSec)} ${check.offsetSec > 0 ? 'behind' : 'ahead of'} the full track, all the way through.`;
        case 'drift': {
            const end = check.offsetSec + check.driftPpm / 1e6 * check.fullSec;
            return `The backing track runs ${speedShare(check.driftPpm)} ${check.driftPpm > 0 ? 'slower' : 'faster'} than the full track: `
                + `it is ${behind(check.offsetSec)} at the start and ${behind(end)} at the end.`;
        }
        case 'partial':
            return 'Part of the backing track does not match the full track, so it cannot be lined up all the way through.';
        default:
            if (check.reason === 'silent') return 'One of the two tracks is silent, so they cannot be compared.';
            if (check.reason === 'short') return 'The tracks are too short to compare.';
            if (check.reason === 'speed') return 'The backing track runs more than half a percent faster or slower than the full track, which is more than can be corrected here.';
            return 'The backing track does not sound like the same recording as the full track, so it cannot be lined up with it.';
    }
}

/** One stretch that does not line up, in a sentence. */
export function rangeWords(range: AlignmentRange): string {
    if (range.kind === 'missing') return `From ${clock(range.fromSec)} to ${clock(range.toSec)} of the song, the backing track has nothing: that part is missing from it.`;
    if (range.kind === 'extra') {
        return `At ${clock(range.fromSec)} of the song, the backing track plays ${howLong(range.backingToSec - range.backingFromSec)} that the full track does not have.`;
    }
    return `From ${clock(range.fromSec)} to ${clock(range.toSec)} of the song, the two tracks do not match.`;
}

/** How sure the check is, as the plan's three bands. */
export function sureWords(check: AlignmentCheck): string {
    // Rounded down, so a result just short of a band is never shown with that band's number.
    const share = `${Math.floor(check.confidence * 100 + 1e-9)} in 100`;
    if (check.status === 'incompatible' || check.status === 'partial') return '';
    if (check.confidence >= 0.8) return `The check is sure of this (${share}).`;
    if (check.confidence >= 0.5) return `The check is fairly sure of this (${share}). Listen before you rely on it.`;
    return `The check is not sure of this (${share}), so it is not offered as a correction. You can still set one by ear.`;
}

/** What a correction does to the backing track: "moved 350 ms earlier and played 0.03% faster", or "not moved". */
export function correctionWords(c: Correction | null | undefined): string {
    if (!c || (c.offsetSec === 0 && c.driftPpm === 0)) return 'not moved';
    const move = c.offsetSec === 0 ? '' : `moved ${howLong(c.offsetSec)} ${c.offsetSec > 0 ? 'earlier' : 'later'}`;
    const speed = c.driftPpm === 0 ? '' : `played ${speedShare(c.driftPpm)} ${c.driftPpm > 0 ? 'faster' : 'slower'}`;
    return move && speed ? `${move} and ${speed}` : move || speed;
}

/** The one line the Result view shows about the backing track. */
export function stripWords(state: {
    phase: 'checking' | 'done' | 'failed';
    check: AlignmentCheck | null;
    /** The correction the project holds for these two tracks, if any. */
    held: (Correction & { method: 'auto' | 'manual'; checked: boolean }) | null;
    /** The check applied it by itself, to a project just made. */
    auto?: boolean;
}): string {
    const { held } = state;
    if (held) {
        if (held.offsetSec === 0 && held.driftPpm === 0) return held.checked ? 'Backing track: checked by ear, and left as it is.' : 'Backing track: left as it is.';
        const how = correctionWords(held);
        if (state.auto) return `The backing track did not line up with the full track, so in the Backing video it is ${how}.`;
        return `Backing track: ${how} in the Backing video${held.checked ? ', and checked by ear' : ''}.`;
    }
    if (state.phase === 'checking') return 'Checking the backing track against the full track…';
    if (state.phase === 'failed' || !state.check) return 'The backing track could not be checked against the full track.';
    const advice = adviceFor(state.check);
    if (advice === 'none') return 'Backing track: lines up with the full track.';
    if (advice === 'never') return `Backing track: ${shortly(state.check)}`;
    return `${resultWords(state.check)} The Backing video plays it as it is until you line it up.`;
}

/** A result that is not offered as a correction, in a few words. */
function shortly(check: AlignmentCheck): string {
    if (check.status === 'offset' || check.status === 'drift') return 'it may not line up with the full track, but the check is not sure.';
    if (check.status === 'partial') return 'part of it does not match the full track.';
    if (check.reason === 'silent') return 'one of the two tracks is silent.';
    if (check.reason === 'short') return 'the tracks are too short to check.';
    if (check.reason === 'speed') return 'its speed is too far from the full track\'s to correct.';
    return 'it does not sound like the same recording as the full track.';
}
