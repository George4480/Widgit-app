// What a person is told once a project has opened, from a project file or a package: what came back, what was
// repaired, and what is missing, with how to bring each missing thing back (the owner's review of 18 December: "Show
// what was restored, what was repaired and what's missing"). Pure: the app gathers the facts, and this writes the
// words and decides where each goes, so a project file and a package are reported alike, and every warning a load
// raises is said once.

import type { Issue } from './issues';
import { nameList, pageList, skippedNote } from './board';
import { lostPicturesNote, UNREADABLE_PICTURE } from './notes';

/** The host could not decode the song held for a project, which opens without sound (KD78). */
export const UNREADABLE_SONG = 'song.unreadable';

/**
 * Warnings that repair nothing: the file opened as it is, and there is something to know about it. It was saved by a
 * newer version, or has a section this version does not know (either is lost if it is saved again), or keeps its
 * reading order the way an older version did (brought up to date, nothing lost).
 */
const CAUTIONS: ReadonlySet<string> = new Set(['version.newer', 'key.unknown', 'sequence.legacy']);

/** Repairs of one kind past this many are counted on one line, not listed. */
export const SHOWN_OF_A_KIND = 3;

export interface LoadReport {
    /** What opened: `Project "Micro" is open.` */
    title: string;
    /** What came back: the cues and how many are timed, then the pictures and the songs. Never empty. */
    restored: string[];
    /** What the file held that could not be used as it was, each saying what it is now. */
    repaired: string[];
    /** What the project needs that is not here, each with how to bring it back. */
    missing: string[];
    /** Anything else to know: files offered that could not be used, and why; a file from a newer version. */
    notes: string[];
}

/** What the file itself gave back. */
export interface StepFacts {
    /** 'board' is a printable board: tiles on pages, with no song and nothing timed. */
    mode: string;
    pages: number;
    tiles: number;
    /** The steps of the song, and how many of them have a recorded timing. */
    steps: number;
    timed: number;
}

/** The pictures behind the tiles: the board's pages. */
export interface PictureFacts {
    /** Pages (from 0) whose tiles take their pictures from the board: every page but one whose tiles all have their own. */
    needed: readonly number[];
    /** Pages (from 0) that took their pictures back as the project opened, and the files they came from. */
    restored: readonly number[];
    from: readonly string[];
    /** The names of the files the pages still without their pictures need, as the project records them; empty if it does not say. */
    needs: readonly string[];
    /** Files that may be the board of a project saved before boards were named by content: the person is asked next. */
    asking?: readonly string[];
    /** Pages whose picture could not be drawn from the file offered, because the file's page is another size. */
    unfit?: readonly number[];
    /** Files offered that could not be read, when the others were judged without them. */
    skipped?: readonly string[];
    /** Why the files offered were not used, or could not be drawn: one sentence, as the board's own messages say it. */
    problem?: string | null;
}

/** The two tracks of a karaoke project: the vocal track it is timed against, and the backing track. */
export type Track = 'vocal' | 'backing';

export interface SongFacts {
    /** The file each track was made with, as the project names it: '' where it has the track but does not say which file, null where it has no such track. */
    named: Record<Track, string | null>;
    /** The file held for each track now, by name; null where none is. */
    held: Record<Track, string | null>;
    /** The held track the load could not decode (the load says so in its own warning). */
    unreadable?: Track | null;
    /**
     * Held tracks that are not one of the project's own recordings, by content (known only where the project names its
     * tracks by content: a song from another project, say). Each is in use, but it is not back, so the project's own
     * track is missing.
     */
    other?: readonly Track[];
    /**
     * The song held for the players (the vocal track if one is held, else the backing track) is not one of the project's
     * own recordings: the sentence that says so, naming the one the cues were timed against. That track is one of
     * `other` as well.
     */
    mismatch?: string | null;
    /**
     * A board made from cards, with no song held: its audio is made from its music, not added as a file. 'again' where
     * it is being made again now, 'create' where the place to make it is Create.
     */
    made?: 'again' | 'create' | null;
}

export interface ReportFacts {
    /** The song's title; empty if it has none. */
    title: string;
    steps: StepFacts;
    /** Null for a project with no board behind it (a printable board made on a blank page). */
    pictures: PictureFacts | null;
    /** Null for a project with no songs (a printable board). */
    songs: SongFacts | null;
    /** The warnings the load raised, in the order it raised them. */
    issues: readonly Issue[];
    /** Anything else the opening found to say, for the notes (a package's files the project does not use). */
    notes?: readonly string[];
}

interface Lines {
    restored: string[];
    missing: string[];
    notes: string[];
}

const NOTHING: Lines = { restored: [], missing: [], notes: [] };

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What the file itself gave back: its tiles, or its cues (the steps of its reading order) and how many are timed. */
export function stepsLine(s: StepFacts): string {
    if (s.mode === 'board') return `${plural(s.tiles, 'tile')} on ${plural(s.pages, 'page')}.`;
    if (s.steps === 0) return 'No cues yet.';
    const timing = s.timed >= s.steps ? (s.steps === 1 ? 'timed' : 'all timed')
        : s.timed <= 0 ? (s.steps === 1 ? 'not timed yet' : 'none timed yet')
            : `${s.timed} of them timed`;
    return `${plural(s.steps, 'cue')}, ${timing}.`;
}

/** Where the board's pictures stand: which pages have them back, which do not, and how to put them back. */
export function pictureLines(p: PictureFacts): Lines {
    const back = new Set(p.restored);
    const unfit = p.unfit ?? [];
    const left = p.needed.filter((i) => !back.has(i) && !unfit.includes(i));
    const restored: string[] = [];
    if (p.restored.length > 0) {
        const all = left.length === 0 && unfit.length === 0;
        restored.push(`The pictures${all ? '' : ` for ${pageList(p.restored)}`}, from ${nameList(p.from)}.`);
    }
    const missing: string[] = [];
    if (left.length > 0) {
        const which = p.restored.length === 0 && unfit.length === 0 ? 'The pictures' : `The pictures for ${pageList(left)}`;
        if (p.asking && p.asking.length > 0) {
            missing.push(`${which}. You will be asked next whether to use ${nameList(p.asking)} for them.`);
        } else {
            const board = p.needs.length > 0 ? nameList(p.needs) : 'the board this project was made from (its PDF or pictures)';
            missing.push(`${which}. Drop ${board} on the page to put them back.`);
        }
    }
    if (unfit.length > 0) {
        missing.push(`The pictures for ${pageList(unfit)}, which could not be drawn from the file offered: ${unfit.length === 1 ? 'its' : 'their'} size differs from the project's.`);
    }
    const notes = [...(p.skipped && p.skipped.length > 0 ? [skippedNote(p.skipped)] : []), ...(p.problem ? [p.problem] : [])];
    return { restored, missing, notes };
}

const TRACKS: readonly Track[] = ['vocal', 'backing'];
const track = (which: Track, name: string): string => `the ${which} track${name ? `, "${name}"` : ''}`;
const toAdd = (n: number): string => {
    const it = n === 1 ? 'it' : 'them';
    return `To add ${it}, reload See Song, add ${it} at the Upload step, then open this project again.`;
};

/**
 * Where the songs stand: the tracks that came back, and the ones the project needs that are not here. A track is back
 * when the file held for it could be read and is not another recording than the project's own; a track the project
 * names is missing otherwise, with how to add it. A held track that is another recording is said, with what it means
 * for the cues: the players' song is out of step with them, and a backing track is heard only in a Backing Video.
 */
export function songLines(s: SongFacts, steps: StepFacts): Lines {
    if (s.made === 'again') return { ...NOTHING, notes: ['Its audio is being made again, as it was made: at its tempo, with its sound.'] };
    if (s.made === 'create') {
        return { ...NOTHING, missing: ['This board was made from cards in Create. Open it there, from the same cards, to make its audio again.'] };
    }
    // The players are given the vocal track if one is held, else the backing track: the one a mismatch is about.
    const playing: Track | null = s.held.vocal !== null ? 'vocal' : s.held.backing !== null ? 'backing' : null;
    const usable = (k: Track): boolean => s.held[k] !== null && s.unreadable !== k;
    const other = (k: Track): boolean => (s.other ?? []).includes(k) || (!!s.mismatch && k === playing);
    const back = (k: Track): boolean => usable(k) && !other(k);
    const restored = TRACKS.filter(back).map((k) => `${capital(track(k, s.held[k]!))}.`);
    const lacking = TRACKS.filter((k) => s.named[k] !== null && !back(k));
    const missing: string[] = [];
    if (lacking.length > 0) {
        const [first, second] = lacking.map((k) => track(k, s.named[k]!));
        // "the vocal track, "a.wav", and the backing track", but "the vocal track and the backing track".
        const both = second === undefined ? first : `${first}${s.named[lacking[0]] ? ', and ' : ' and '}${second}`;
        missing.push(`${capital(both)}. ${toAdd(lacking.length)}`);
    } else if (TRACKS.every((k) => s.named[k] === null && !usable(k)) && steps.timed > 0) {
        // Timed against a song the file does not name (a hand-written file, or one from before songs were named).
        missing.push(`The song this project was timed against. ${toAdd(1)}`);
    }
    // A song that cannot be played cannot be out of step with the cues: that it could not be read is said instead.
    if (s.mismatch && !s.unreadable) missing.push(s.mismatch);
    // With the vocal track in the players, the backing track is heard only in a Backing Video.
    if (playing === 'vocal' && usable('backing') && other('backing')) {
        missing.push(`The backing track loaded now ("${s.held.backing}") is not this project's, so a Backing Video made with it may not line up with the cues.`);
    }
    return { restored, missing, notes: [] };
}

/**
 * Every warning, once, where it belongs: a tile picture or a song that could not be read is missing; a caution is a
 * note; anything else is a repair. Repairs are grouped by kind, in the order each kind was first raised, and past
 * SHOWN_OF_A_KIND of a kind the rest are counted.
 */
export function issueLines(issues: readonly Issue[]): { repaired: string[]; pictures: string[]; songs: string[]; notes: string[] } {
    const warnings = issues.filter((i) => i.level === 'warning');
    const kinds = new Map<string, string[]>();
    for (const w of warnings) {
        if (CAUTIONS.has(w.code) || w.code === UNREADABLE_PICTURE || w.code === UNREADABLE_SONG) continue;
        const list = kinds.get(w.code);
        if (list) list.push(w.message);
        else kinds.set(w.code, [w.message]);
    }
    const repaired: string[] = [];
    for (const messages of kinds.values()) {
        repaired.push(...messages.slice(0, SHOWN_OF_A_KIND));
        const rest = messages.length - SHOWN_OF_A_KIND;
        if (rest > 0) repaired.push(`…and ${rest} more of the same kind.`);
    }
    const pictures = lostPicturesNote(warnings);
    return {
        repaired,
        pictures: pictures ? [pictures] : [],
        songs: warnings.filter((w) => w.code === UNREADABLE_SONG).map((w) => w.message),
        notes: warnings.filter((w) => CAUTIONS.has(w.code)).map((w) => w.message),
    };
}

/** The report on a project that has opened. */
export function loadReport(f: ReportFacts): LoadReport {
    const said = issueLines(f.issues);
    const pictures = f.pictures ? pictureLines(f.pictures) : NOTHING;
    const songs = f.songs ? songLines(f.songs, f.steps) : NOTHING;
    return {
        title: f.title ? `Project "${f.title}" is open.` : 'The project is open.',
        restored: [stepsLine(f.steps), ...pictures.restored, ...songs.restored],
        repaired: said.repaired,
        // A song held that could not be read is said before the tracks to add: what happened, then what to do.
        missing: [...pictures.missing, ...said.pictures, ...said.songs, ...songs.missing],
        notes: [...said.notes, ...pictures.notes, ...songs.notes, ...(f.notes ?? [])],
    };
}
