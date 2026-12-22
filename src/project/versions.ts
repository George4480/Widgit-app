// The versions of a song a project keeps (format 0.2.3, `versions`).
//
// One project, one set of pictures and cue times, and up to three versions of its sound: Full (the full track),
// Backing only (the backing track) and Reduced vocal (the two mixed, so the singing is quieter). The first two are
// the project's tracks and need nothing more kept. The third needs one number, the singing's level, and that is all
// this holds. Whether the two tracks may be mixed at all is not kept: it is found again from the tracks themselves
// each time (src/audio/versions.ts), so a file cannot say that two recordings belong together.
//
// A file is whatever was found on a disk, so the record is read whole or left out and said.

import { isFiniteNumber, isRecord } from './guards';
import { issueWarning, type Issue } from './issues';
import type { ModelVersions } from './model';

/**
 * The singing levels a project may hold, as shares of the singing's own level. 0 would be the Backing only version
 * and 1 the Full version, which are versions of their own, so neither is a Reduced vocal.
 */
export const VOICE_LIMITS = Object.freeze({ min: 0.01, max: 0.99 });

/** Whether a number is a level a Reduced vocal may have. */
export const isVoice = (v: unknown): v is number => isFiniteNumber(v) && v >= VOICE_LIMITS.min && v <= VOICE_LIMITS.max;

/** A record as the app holds it, or null for anything that is not one whole. */
export function versionsOf(raw: unknown): ModelVersions | null {
    if (!isRecord(raw) || !isRecord(raw.reducedVocal)) return null;
    const { voice } = raw.reducedVocal;
    return isVoice(voice) ? { reducedVocal: { voice } } : null;
}

/** The file's `versions` section as the record it holds; undefined for none. What cannot be read is left out and said. */
export function readVersions(raw: unknown, issues: Issue[]): ModelVersions | undefined {
    if (raw === undefined || raw === null) return undefined;
    const read = versionsOf(raw);
    if (read) return read;
    issues.push(issueWarning('versions.invalid', 'versions',
        'The Reduced vocal version could not be read, so it was left out. The Full and Backing videos are not affected.'));
    return undefined;
}
