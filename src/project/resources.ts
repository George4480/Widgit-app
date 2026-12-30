// The music a board made from cards was made with (format 0.2.1).
//
// A board made in Create is timed from a tempo, not tapped to a song: its tracks are made from the cards. Its project
// keeps what they were made from (the tune as a rhythm or pitch definition, src/music) and how it was played (the
// instrument or pitched sound, and whether the steady beat plays with it), so a reopened board shows on its Audio panel
// what it was made with and can be made again from it, at that tempo, in that key, with that sound. The owner found a
// reopened board back at the defaults (80 beats a minute, Clap) when it had been made at 40 on the wood block.
//
// A tune written on the stave (Notation's Create, src/workspace/stave-maker.ts) is kept the same way, with how its notes
// are shown (`stave`): it opens on the stave as it was written.
//
// Pure: checked here, used by the makers (src/workspace/make-board.ts, stave-maker.ts) and the compilers
// (src/teach/compile-board.ts, compile-stave.ts).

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

/** How a board written on the stave (Notation's Create) shows its notes: in their bells' colours, and with their pitches under them. */
export interface StaveLook {
    colours: boolean;
    names: boolean;
}

/** The music a board made from cards was made with. */
export interface BoardResource {
    /** Names it in the project: lower-case words joined by hyphens. A board's is "board". */
    id: string;
    kind: 'rhythm' | 'pitch';
    /** The cards it was made from: the resource set's id ("rhythm", "syllables", "pitch", "handsigns", "notation", "pitches"). */
    set: string;
    /** The tune it was timed from: its tempo, count-in, key (a tune) and every card as an event, in reading order. */
    definition: RhythmDefinition | PitchDefinition;
    sound: ResourceSound;
    /**
     * A tune written on the stave rather than made from cards (Notation's Create, set "notation"): how its notes are
     * shown. Its key and time are the definition's tonic and bar; each event a note or a rest of the board's boxes.
     */
    stave?: StaveLook;
}

/** More than this many and the rest are left out: a project made in Create has one. */
export const RESOURCE_LIMIT = 16;

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isName = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length <= max && NAME.test(v);

/**
 * The music each set of cards makes: a rhythm (Fruit characters, Syllables) or a tune (Bells, Hand signs, Stave and Pitch
 * cards). These are the sets of src/teach/resource-sets.ts, a rhythm's cards timed by division and a tune's held; a test
 * holds the two together. A set this build does not know is not checked: the board maker says where it was made.
 */
export const SET_KINDS: Readonly<Record<string, BoardResource['kind']>> = {
    rhythm: 'rhythm', syllables: 'rhythm',
    pitch: 'pitch', handsigns: 'pitch', notation: 'pitch', pitches: 'pitch',
};
/** Those whose tune sounds in a key the teacher chooses. (A rhythm has none, and a written pitch is itself.) */
export const IN_A_KEY: readonly string[] = ['pitch', 'handsigns'];
const music = (kind: BoardResource['kind']) => (kind === 'pitch' ? 'a tune' : 'a rhythm');

/** What makes `raw` unusable as a board's music, in words, or null when it can be used. */
export function resourceProblem(raw: unknown): string | null {
    if (!isRecord(raw)) return 'it is not a record';
    if (!isName(raw.id)) return 'its id is not lower-case words joined by hyphens';
    if (raw.kind !== 'rhythm' && raw.kind !== 'pitch') return 'it is neither a rhythm nor a tune';
    if (!isName(raw.set, 40)) return 'the cards it was made from are not named';
    // A tune said to be made from rhythm cards would be read by the maker as rhythms, and the other way round (KD88).
    const made = Object.hasOwn(SET_KINDS, raw.set) ? SET_KINDS[raw.set] : undefined;
    if (made !== undefined && made !== raw.kind) return `its music is ${music(raw.kind)}, but it was made from cards for ${music(made)}`;
    const problems = raw.kind === 'rhythm' ? validateRhythm(raw.definition) : validatePitch(raw.definition);
    if (problems.length > 0) return `its music is not valid (${problems[0].path ? `${problems[0].path} ` : ''}${problems[0].message})`;
    const s = raw.sound;
    if (!isRecord(s) || typeof s.beat !== 'boolean') return 'how it was played is not given';
    if (raw.kind === 'rhythm' ? !isName(s.instrument, 40) : !isName(s.sound, 40)) return 'its sound is not named';
    if (raw.stave !== undefined) {
        // A rhythm is not written on the stave; a tune is, with a yes or no for each way its notes can be shown.
        const look = raw.stave;
        if (raw.kind !== 'pitch' || !isRecord(look) || typeof look.colours !== 'boolean' || typeof look.names !== 'boolean') return 'how its stave shows the notes is not given';
    }
    return null;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** A copy of a usable resource with only the parts this build knows. */
function cleaned(r: BoardResource): BoardResource {
    const sound: ResourceSound = r.kind === 'rhythm'
        ? { instrument: r.sound.instrument as string, beat: r.sound.beat }
        : { sound: r.sound.sound as string, beat: r.sound.beat };
    return {
        id: r.id, kind: r.kind, set: r.set, definition: clone(r.definition), sound,
        ...(r.stave ? { stave: { colours: r.stave.colours, names: r.stave.names } } : {}),
    };
}

/**
 * What can still be done once the music a board was made with is left out. A card is known by its picture, and how long
 * a card held as a note is held by what is drawn on it, so the Audio panel makes a board's audio again from the cards on
 * it. Its tempo, and the key bells and hand signs sounded in, were in the music and nowhere else: the panel has the first
 * it offers in their place, and that they went is said. A tune written on the stave has no cards, so it is known only from
 * the music: without it, its audio cannot be made again. Of cards this build does not know, or does not name, nothing is
 * promised.
 */
function withoutMusic(raw: unknown): string {
    if (!isRecord(raw) || !isName(raw.set, 40) || !Object.hasOwn(SET_KINDS, raw.set)) return '';
    return raw.set === 'notation'
        ? ', and without it this board\'s audio cannot be made again from its cards'
        : `, its tempo${IN_A_KEY.includes(raw.set) ? ' and key' : ''} with it. Change ${IN_A_KEY.includes(raw.set) ? 'them' : 'it'} under Audio, on the page in Create that has its cards, and its audio is made again`;
}

/**
 * The usable resources of a file's `resources`, in their order. One that cannot be used is left out with a warning that
 * says what can still be done without it (withoutMusic): the board still opens.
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
                `The music this board was made with could not be used (${problem}), so it was left out${withoutMusic(r)}.`));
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
