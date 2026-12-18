// The music a board made from cards was made with (format 0.2.1).
//
// A board made in Create is timed from a tempo, not tapped to a song: its tracks are made from the cards. Its project
// keeps what they were made from (the tune as a rhythm or pitch definition, src/music) and how it was played (the
// instrument or pitched sound, and whether the steady beat plays with it), so a reopened board shows on its Audio panel
// what it was made with and can be made again from it, at that tempo, in that key, with that sound. The owner found a
// reopened board back at the defaults (80 beats a minute, Clap) when it had been made at 40 on the wood block.
//
// Pure: checked here, used by the maker (src/workspace/make-board.ts) and the compiler (src/teach/compile-board.ts).

import { validatePitch, type PitchDefinition } from '../music/pitch';
import { validateRhythm, type RhythmDefinition } from '../music/rhythm';
import { isRecord } from './guards';
import { issueWarning, type Issue } from './issues';

/** How a board's Full track was played: the instrument (a rhythm) or pitched sound (a tune), and the steady beat. */
export interface ResourceSound {
    /** Rhythm: an instrument id from src/teach/instruments.ts. */
    instrument?: string;
    /** Pitch: a sound id from src/teach/pitch-sounds.ts. */
    sound?: string;
    /** Whether the steady beat plays with the sounds in the Full track (the Backing track is the beat alone). */
    beat: boolean;
}

/** The music a board made from cards was made with. */
export interface BoardResource {
    /** Names it in the project: lower-case words joined by hyphens. A board's is "board". */
    id: string;
    kind: 'rhythm' | 'pitch';
    /** The cards it was made from: the resource set's id ("fruit", "syllables", "bells", "handsigns", "stave", "pitches"). */
    set: string;
    /** The tune it was timed from: its tempo, count-in, key (a tune) and every card as an event, in reading order. */
    definition: RhythmDefinition | PitchDefinition;
    sound: ResourceSound;
}

/** More than this many and the rest are left out: a project made in Create has one. */
export const RESOURCE_LIMIT = 16;

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isName = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length <= max && NAME.test(v);

/** What makes `raw` unusable as a board's music, in words, or null when it can be used. */
export function resourceProblem(raw: unknown): string | null {
    if (!isRecord(raw)) return 'it is not a record';
    if (!isName(raw.id)) return 'its id is not lower-case words joined by hyphens';
    if (raw.kind !== 'rhythm' && raw.kind !== 'pitch') return 'it is neither a rhythm nor a tune';
    if (!isName(raw.set, 40)) return 'the cards it was made from are not named';
    const problems = raw.kind === 'rhythm' ? validateRhythm(raw.definition) : validatePitch(raw.definition);
    if (problems.length > 0) return `its music is not valid (${problems[0].path ? `${problems[0].path} ` : ''}${problems[0].message})`;
    const s = raw.sound;
    if (!isRecord(s) || typeof s.beat !== 'boolean') return 'how it was played is not given';
    if (raw.kind === 'rhythm' ? !isName(s.instrument, 40) : !isName(s.sound, 40)) return 'its sound is not named';
    return null;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** A copy of a usable resource with only the parts this build knows. */
function cleaned(r: BoardResource): BoardResource {
    const sound: ResourceSound = r.kind === 'rhythm'
        ? { instrument: r.sound.instrument as string, beat: r.sound.beat }
        : { sound: r.sound.sound as string, beat: r.sound.beat };
    return { id: r.id, kind: r.kind, set: r.set, definition: clone(r.definition), sound };
}

/**
 * The usable resources of a file's `resources`, in their order. One that cannot be used is left out with a warning: the
 * board still opens, and its audio can still be made again from the Audio panel, from its defaults.
 */
export function readResources(raw: unknown, issues: Issue[]): BoardResource[] | undefined {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) {
        issues.push(issueWarning('resources.not-list', 'resources', 'The music this project was made with is not a list, so it was left out.'));
        return undefined;
    }
    if (raw.length > RESOURCE_LIMIT) {
        issues.push(issueWarning('resources.too-many', 'resources', `The project lists more than ${RESOURCE_LIMIT} pieces of music; the rest were left out.`));
    }
    const out: BoardResource[] = [];
    const seen = new Set<string>();
    raw.slice(0, RESOURCE_LIMIT).forEach((r, i) => {
        const problem = resourceProblem(r);
        if (problem) {
            issues.push(issueWarning('resource.invalid', `resources[${i}]`,
                `The music this board was made with could not be used (${problem}), so it was left out; its audio can be made again from the Audio panel.`));
            return;
        }
        const rec = r as BoardResource;
        if (seen.has(rec.id)) {
            issues.push(issueWarning('resource.duplicate', `resources[${i}]`, `Two pieces of music are called "${rec.id}"; the first was kept.`));
            return;
        }
        seen.add(rec.id);
        out.push(cleaned(rec));
    });
    return out;
}

/** The board's music, when the project has one: the resource called "board". */
export const boardResourceOf = (resources: readonly BoardResource[] | undefined): BoardResource | undefined =>
    resources?.find((r) => r.id === 'board');
