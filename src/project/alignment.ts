// The backing track's place against the full track, as a project keeps it (format 0.2.2, `timing.alignment`).
//
// A file is whatever was found on a disk, so the record is read defensively: one that cannot be read whole is left
// out and said, never half used, because half a correction (an offset without its drift) is a wrong correction. And
// it holds for two tracks only, named by content: a record made for other tracks than the project's is left out too.

import { isFiniteNumber, isRecord } from './guards';
import { isAssetId } from './ids';
import { issueWarning, type Issue } from './issues';
import type { AlignmentStatus, ModelAlignment, ModelAudio } from './model';

/** The furthest a correction may move the backing track, and the most it may change its speed (half a percent). */
export const ALIGNMENT_LIMITS = Object.freeze({ offsetSec: 600, driftPpm: 5000 });

const STATUSES: readonly AlignmentStatus[] = ['aligned', 'offset', 'drift', 'partial', 'incompatible'];

/** A record as the app holds it, or null for anything that is not one whole. */
export function alignmentOf(raw: unknown): ModelAlignment | null {
    if (!isRecord(raw)) return null;
    const { offsetSec, driftPpm, levelDb, confidence, status, method, checked, checkedHashes } = raw;
    if (!isFiniteNumber(offsetSec) || Math.abs(offsetSec) > ALIGNMENT_LIMITS.offsetSec) return null;
    if (!isFiniteNumber(driftPpm) || Math.abs(driftPpm) > ALIGNMENT_LIMITS.driftPpm) return null;
    if (!isFiniteNumber(levelDb) || !isFiniteNumber(confidence) || confidence < 0 || confidence > 1) return null;
    if (!STATUSES.includes(status as AlignmentStatus)) return null;
    if (method !== 'auto' && method !== 'manual') return null;
    if (checked !== undefined && typeof checked !== 'boolean') return null;
    if (!isRecord(checkedHashes) || !isAssetId(checkedHashes.full) || !isAssetId(checkedHashes.backing)) return null;
    return {
        offsetSec, driftPpm, levelDb, confidence,
        status: status as AlignmentStatus,
        method,
        checked: checked === true,
        checkedHashes: { full: checkedHashes.full, backing: checkedHashes.backing },
    };
}

/** The file's `timing` section as the record it holds; undefined for none. What cannot be read is left out and said. */
export function readAlignment(timing: unknown, issues: Issue[]): ModelAlignment | undefined {
    if (timing === undefined || timing === null) return undefined;
    const said = () => {
        issues.push(issueWarning('alignment.invalid', 'timing.alignment',
            "The backing track's timing correction could not be read, so it was left out: the backing track plays as its file has it."));
        return undefined;
    };
    if (!isRecord(timing)) return said();
    if (timing.alignment === undefined || timing.alignment === null) return undefined;
    return alignmentOf(timing.alignment) ?? said();
}

/** Whether a record was made for exactly these two tracks. A project with one track has no such pair, so none holds for it. */
export const alignmentHolds = (alignment: ModelAlignment | null | undefined, audio: ModelAudio | null | undefined): alignment is ModelAlignment =>
    !!alignment && !!audio && alignment.checkedHashes.full === audio.full && alignment.checkedHashes.backing === audio.backing;

/** Whether a record moves the backing track at all. One that does not (a pair marked as checked as it stands) changes no sound. */
export const alignmentMoves = (alignment: Pick<ModelAlignment, 'offsetSec' | 'driftPpm'> | null | undefined): boolean =>
    !!alignment && (alignment.offsetSec !== 0 || alignment.driftPpm !== 0);
