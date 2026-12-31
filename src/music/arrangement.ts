// What a piece of several parts IS, apart from how it is drawn or sounded.
//
// The lanes of a video have two uses, and they are kept apart (the owner, 27 December 2026):
//
//   1. One phrase, three representations. One tune shown as its rhythm cards, its stave and its bells, lit on the same
//      beat (docs/cohesion.md, stage A). Nothing here is used by it, and nothing here changes it.
//   2. One piece, several parts. Independent parts played at the same time by different groups, each lane a different
//      part. That piece is an arrangement, and this file says what one is.
//
// An arrangement is parts on one timeline. The timeline is counted in beats from the piece's first beat, at one tempo,
// in one time where the piece has bars. A part is not a lane and not a section of the app: it has a name of its own that
// lasts, its own music, its own sound, and its own way of being shown, and any of those can change without the others.
// So Rhythm, Notation and Pitch are where a part may have been made, never what it has to be: two parts may both be
// rhythms, and a tune may be shown as bells, on the stave or as the syllables of its rhythm.
//
// A part's music is a copy of the music it was brought in as (src/music/rhythm.ts, pitch.ts), whole and unchanged, with
// what its numbers mean said beside it rather than guessed:
//
//   - `bars`: whether it is written in bars. Only then are its beats in a bar its own time; a board of cards says 4
//     because the format wants a number, and nobody chose it.
//   - `tonal` (a tune): what its tonic is. A key it is written in (`key`), the key its scale points are heard in (`do`), or
//     nothing at all (`written`: note cards are pitches with no do, filed under C because they must be filed under something).
//     A rhythm has no tonic, and is given none.
//
// Nothing here moves a note. Parts in different keys are said to be (`findingsOf`), and each sounds where its own music
// puts it. A part's events are never split, joined or re-barred: a part written in bars is whole bars long and comes in
// on a bar line, in a piece of its own time, so every tie it has is the tie it had, the first time through and every other.
//
// A part comes in on the beat its `entry` names and ends when its music does. Where that is before the piece ends, it
// does what the teacher chose for it, and never repeats unless that was the choice:
//
//   - `once`      it has finished: nothing more is played, and nothing more is its to show;
//   - `ostinato`  it starts again: as many times as it says (`times`), and then it has finished; or, with no number,
//                 for as long as the piece lasts, stopping where the piece does;
//   - `silent`    it rests to the end of the piece, counting with the others.
//
// The piece lasts as long as its longest part that ends by itself (one played once, or a set number of times), and
// where it has bars, to the end of the bar that part ends in: a piece in bars does not stop part of the way through one.
// A part that repeats for as long as the piece lasts never makes it longer. A teacher may say how long the piece is
// instead (`ends`): never shorter than its parts that end by themselves take, so that nothing of them is cut off, and
// the one way a piece whose every part repeats without a number has an end. Without it, such a piece is refused.
//
// A tune sounds where its own music puts it. A teacher may put its tonic somewhere else for this piece (a part's
// `tonic`): the tune's own music is not changed by that, so what it was is always there to go back to, and nothing
// moves a note unless a teacher says so.
//
// Where a sound falls is a whole number of beats and an exact fraction of a beat, as in a rhythm, and every time in
// seconds is worked out from the beats before it, never by adding earlier times: parts of different lengths and
// different rhythms stay together to the last beat of a long piece.
//
// Pure data and pure functions: nothing here touches the page, a sound or a file.

import { BROKEN_VERSION, PITCH_LIMITS, isBroken, isBrokenTune, keyName, ofQuarters, quarters, validateTune, type BrokenNote, type Tune } from './pitch';
import { RHYTHM_LIMITS, validateRhythm, type Click, type Fraction, type Problem, type RhythmDefinition, type Schedule } from './rhythm';

/**
 * The versions of a piece, and what each has that the one before has not. A piece says the first that has everything in
 * it (versionOf), so that every build that can read it does; one that cannot is told so by the version, and says that a
 * newer build saved it and leaves it as it is, where a way of being shown that it does not know would be damage to it.
 *
 *   1  parts shown as cards, or on the stave
 *   2  a rhythm written on one line, as untuned percussion is written
 *   3  a tune with broken beats: notes inside a beat, and notes lowered or raised (BrokenTune, pitch.ts)
 */
export type ArrangementVersion = 1 | 2 | 3;
/** The newest of them: every one up to it is read. */
export const ARRANGEMENT_VERSION: ArrangementVersion = 3;

/** What a part does where its music ends before the piece does. */
export type WhenShorter = 'once' | 'ostinato' | 'silent';
export const WHEN_SHORTER: readonly WhenShorter[] = ['once', 'ostinato', 'silent'];

/** What a tune's tonic is: the key it is written in, the key its scale points are heard in, or nothing (written pitches, which have no do). */
export type Tonal = 'key' | 'do' | 'written';
export const TONALS: readonly Tonal[] = ['key', 'do', 'written'];

/** A part's music: a rhythm (sounds with no pitch) or a tune (notes), as it was brought in, and what its numbers mean. */
export type PartMusic =
    | { readonly kind: 'rhythm'; readonly definition: RhythmDefinition; readonly bars: boolean }
    | { readonly kind: 'pitch'; readonly definition: Tune; readonly bars: boolean; readonly tonal: Tonal };

/** How a part is shown in its lane: as cards of a set (a resource set's id); written on the stave; or, a rhythm, written on one line. */
export type Representation =
    | { readonly as: 'cards'; readonly set: string }
    | { readonly as: 'stave'; readonly colours: boolean; readonly names: boolean }
    | { readonly as: 'line' };

/** How a part is heard. */
export interface PartSound {
    /** What plays it: an instrument's id (a rhythm) or a pitched sound's (a tune). */
    readonly voice: string;
    /** How loud, from 0 (not heard) to 100 (as loud as it goes). */
    readonly volume: number;
    readonly muted: boolean;
    /** Heard alone, with any other part marked so: the parts not marked are not heard while one is. */
    readonly solo: boolean;
}

/** Where a part was brought from, as it was then. */
export interface PartSource {
    /** What it was made as: a resource set's id (the cards of a board), or "stave" for a tune written on the stave. */
    readonly set: string;
    /** What it was called there. */
    readonly title: string;
    /** Its music as it was brought in, as a digest ("sha256:" and 64 hex digits): tells this copy from the original as it is now. */
    readonly digest: string;
    /** When it was brought in (an ISO date and time), where that is known. */
    readonly on?: string;
    /** The name of the file it was brought from, where it came from one: what a teacher called it. A hint for a person; it is never used to tell one board from another (the digest is). */
    readonly file?: string;
}

export interface Part {
    /** Names the part for good in its arrangement. It is never its place among the parts, so it is still the part's when the lanes are put in another order. */
    readonly id: string;
    /** What it is called on its lane and in a list of the parts. */
    readonly name: string;
    readonly music: PartMusic;
    /** Null for a part that was not brought from anywhere. */
    readonly from: PartSource | null;
    readonly entry: {
        /** The beat it comes in on: 0 is the piece's first beat. */
        readonly at: number;
        readonly whenShorter: WhenShorter;
        /**
         * For a part that repeats (`ostinato`): how many times its music is played in all, 2 or more. It has finished
         * after the last. Left out, it repeats for as long as the piece lasts.
         */
        readonly times?: number;
    };
    readonly sound: PartSound;
    readonly shown: Representation;
    /**
     * For a tune that has a tonic (a key, or a do): the pitch its tonic sounds on in this piece, as a MIDI note number,
     * where a teacher has put it somewhere other than where its own music has it. Left out, the tune sounds where it
     * was made. Its music is not changed: the same notes of the same scale, from another tonic.
     */
    readonly tonic?: number;
}

export interface Arrangement {
    readonly version: ArrangementVersion;
    /** Names the arrangement: lower-case words joined by hyphens. */
    readonly id: string;
    readonly title: string;
    /** Beats a minute: the one tempo every part is played at. */
    readonly tempo: number;
    /** Beats of clicks before the piece's first beat. */
    readonly countIn: number;
    /** Beats in a bar, where the piece has bars. Null where no part is written in bars and no time was chosen: it has none. */
    readonly time: number | null;
    /** Whether the steady beat plays under the parts. The count-in is heard either way. */
    readonly beat: boolean;
    /**
     * How many beats the piece lasts, where a teacher has said. Left out, it lasts as long as its longest part that ends
     * by itself. It is never less than those parts take, and in a piece with bars it is whole bars.
     */
    readonly ends?: number;
    /** In the order of their lanes, the first at the top. */
    readonly parts: readonly Part[];
}

/** Whether a part's music is a tune with broken beats (BrokenTune). */
export const hasBrokenBeats = ({ music }: Pick<Part, 'music'>): boolean => music.kind === 'pitch' && isBrokenTune(music.definition);
/** The version a piece with these parts says it is: the first that has everything in them. */
export const versionOf = (arr: { readonly parts: readonly Pick<Part, 'shown' | 'music'>[] }): ArrangementVersion =>
    (arr.parts.some(hasBrokenBeats) ? 3 : arr.parts.some((p) => p.shown.as === 'line') ? 2 : 1);

/** What says how long a piece is and where its parts fall in it. */
export type Timeline = Pick<Arrangement, 'parts' | 'time' | 'ends'>;

export const ARRANGEMENT_LIMITS = {
    tempo: RHYTHM_LIMITS.tempo,
    countIn: RHYTHM_LIMITS.countIn,
    time: RHYTHM_LIMITS.beatsPerBar,
    /** The first screens offer three; nothing here is written for three. */
    parts: { min: 1, max: 16 },
    volume: { min: 0, max: 100 },
    /** The longest a piece may run, count-in included. */
    seconds: RHYTHM_LIMITS.seconds,
    /** The most beats a piece of that length can have, at the quickest tempo: no part comes in later. */
    beats: { max: Math.floor(RHYTHM_LIMITS.seconds * RHYTHM_LIMITS.tempo.max / 60) },
    /** How many times a part that repeats a set number of times is played: twice at least, or it would not repeat. */
    times: { min: 2, max: Math.floor(RHYTHM_LIMITS.seconds * RHYTHM_LIMITS.tempo.max / 60) },
} as const;

/** A name cut to `most` units, or one fewer where that would be through a letter: some (a picture of a note among them) are two units long. */
export const cutTo = (name: string, most: number): string => name.slice(0, most).replace(/[\ud800-\udbff]$/, '').trimEnd();

export class ArrangementError extends Error {
    constructor(readonly problems: readonly Problem[]) {
        super(`This arrangement is not valid: ${problems.map((p) => `${p.path}: ${p.message}`).join('; ')}`);
        this.name = 'ArrangementError';
    }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
/** A whole number in a range. Minus nought is not one: it is not what a file can hold, and it is not the nought that comes back from one. */
const inRange = (v: unknown, r: { readonly min: number; readonly max: number }): v is number => isInt(v) && !Object.is(v, -0) && v >= r.min && v <= r.max;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isName = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && NAME.test(v);
const isWords = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
/** A date and time written as above that is one: the thirteenth month and the sixty-first minute have the shape and are not. */
const isDate = (v: unknown): v is string => {
    if (typeof v !== 'string' || !DATE.test(v)) return false;
    const t = Date.parse(v);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === v.slice(0, 19);
};
/** The pitch written pitches are filed under: middle C. They have no do, and must be filed under something (compile-board.ts). */
const WRITTEN_FILED_UNDER = 60;

const ARRANGEMENT_KEYS = ['version', 'id', 'title', 'tempo', 'countIn', 'time', 'beat', 'ends', 'parts'];
const PART_KEYS = ['id', 'name', 'music', 'from', 'entry', 'sound', 'shown', 'tonic'];
const ENTRY_KEYS = ['at', 'whenShorter', 'times'];
const SOUND_KEYS = ['voice', 'volume', 'muted', 'solo'];
const SOURCE_KEYS = ['set', 'title', 'digest', 'on', 'file'];

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A number of beats made up to whole bars. */
const wholeBars = (beats: number, time: number): number => Math.ceil(beats / time) * time;

/** The beats of a list of events, where each is a whole number: what a part's music lasts, once through. */
const beatsOfEvents = (events: unknown): number | null => {
    if (!Array.isArray(events)) return null;
    let total = 0;
    for (const e of events) {
        if (!isRecord(e) || !isInt(e.beats)) return null;
        total += e.beats;
    }
    return total;
};

/**
 * Everything wrong with a value that is meant to be an arrangement, in the order it is found. An empty list means it is
 * one. A file is whatever was found on a disk, so nothing is taken on trust: every part's music is checked as a rhythm
 * or a tune is, and then the rules that hold the parts together.
 */
export function validateArrangement(raw: unknown): Problem[] {
    const problems: Problem[] = [];
    const bad = (path: string, message: string) => { problems.push({ path, message }); };
    if (!isRecord(raw)) return [{ path: '', message: 'An arrangement is an object.' }];

    for (const key of Object.keys(raw)) if (!ARRANGEMENT_KEYS.includes(key)) bad(key, 'is not a part of an arrangement.');
    if (!inRange(raw.version, { min: 1, max: ARRANGEMENT_VERSION })) bad('version', `must be a whole number from 1 to ${ARRANGEMENT_VERSION}.`);
    if (!isName(raw.id, 64)) bad('id', 'must be lower-case words joined by hyphens, up to 64 characters.');
    if (!isWords(raw.title, 120)) bad('title', 'must be some words, up to 120 characters.');
    const L = ARRANGEMENT_LIMITS;
    if (!inRange(raw.tempo, L.tempo)) bad('tempo', `must be a whole number of beats a minute from ${L.tempo.min} to ${L.tempo.max}.`);
    if (!inRange(raw.countIn, L.countIn)) bad('countIn', `must be a whole number of beats from ${L.countIn.min} to ${L.countIn.max}.`);
    const time = raw.time === null ? null : inRange(raw.time, L.time) ? raw.time : undefined;
    if (time === undefined) bad('time', `must be a whole number of beats in a bar from ${L.time.min} to ${L.time.max}, or null for a piece with no bars.`);
    if (typeof raw.beat !== 'boolean') bad('beat', 'must be true or false.');
    const said = raw.ends === undefined ? null : inRange(raw.ends, { min: 1, max: L.beats.max }) ? raw.ends : undefined;
    if (said === undefined) bad('ends', `must be a whole number of beats from 1 to ${L.beats.max}, or left out for a piece that ends when its parts do.`);

    if (!Array.isArray(raw.parts) || raw.parts.length < L.parts.min) {
        bad('parts', 'must list at least one part.');
        return problems;
    }
    if (raw.parts.length > L.parts.max) bad('parts', `can hold at most ${L.parts.max} parts.`);

    const seen = new Set<string>();
    /** The beat the last part to end by itself ends on, where that can be told; and whether any part does. */
    let end = 0;
    let ends = false;
    /** The parts that repeat for as long as the piece lasts. */
    const ostinatos: { at: string; from: number }[] = [];
    // An indexed loop, as a rhythm's events are read: a hole in the list is read as undefined and refused.
    for (let i = 0; i < raw.parts.length; i++) {
        const p: unknown = raw.parts[i];
        const at = `parts[${i}]`;
        if (!isRecord(p)) { bad(at, 'must be an object.'); continue; }
        for (const key of Object.keys(p)) if (!PART_KEYS.includes(key)) bad(`${at}.${key}`, 'is not a part of a part.');
        if (!isName(p.id, 64)) bad(`${at}.id`, 'must be lower-case words joined by hyphens, up to 64 characters.');
        else if (seen.has(p.id)) bad(`${at}.id`, `is used by an earlier part (${p.id}).`);
        else seen.add(p.id);
        if (!isWords(p.name, 60)) bad(`${at}.name`, 'must be some words, up to 60 characters.');

        // Its music: a rhythm or a tune, checked as one, and what its numbers mean.
        const m = p.music;
        let own: number | null = null;
        let bars = false;
        if (!isRecord(m) || (m.kind !== 'rhythm' && m.kind !== 'pitch')) {
            bad(`${at}.music`, 'must be a rhythm or a tune.');
        } else {
            const keys = m.kind === 'pitch' ? ['kind', 'definition', 'bars', 'tonal'] : ['kind', 'definition', 'bars'];
            for (const key of Object.keys(m)) if (!keys.includes(key)) bad(`${at}.music.${key}`, m.kind === 'rhythm' && key === 'tonal' ? 'is not a part of a rhythm: a rhythm has no pitch.' : 'is not a part of a part\'s music.');
            const inside = m.kind === 'rhythm' ? validateRhythm(m.definition) : validateTune(m.definition);
            for (const q of inside) bad(`${at}.music.definition${q.path ? `.${q.path}` : ''}`, q.message);
            if (typeof m.bars !== 'boolean') bad(`${at}.music.bars`, 'must be true (it is written in bars) or false.');
            else bars = m.bars;
            if (m.kind === 'pitch' && !TONALS.includes(m.tonal as Tonal)) bad(`${at}.music.tonal`, 'must be "key" (the key it is written in), "do" (scale points, in the key they are heard in) or "written" (pitches with no do).');
            if (inside.length === 0 && isRecord(m.definition)) {
                own = beatsOfEvents(m.definition.events);
                // Told of broken beats in a piece of an older version, an older build would call the piece damaged, and not newer than it is.
                if (m.kind === 'pitch' && m.definition.version === BROKEN_VERSION && (raw.version === 1 || raw.version === 2)) {
                    bad(`${at}.music.definition.version`, `is a tune with broken beats, which a piece of version ${raw.version} has not: it is a piece of version 3.`);
                }
                // A part written in bars keeps them: the piece is in its time, or the part's ties would not be its own.
                const its = m.definition.beatsPerBar;
                if (bars && time !== undefined && time !== its) {
                    bad(`${at}.music.definition.beatsPerBar`, time === null
                        ? `is its own time (${plural(its as number, 'beat')} in a bar), and the piece has none: the parts of a piece share its time.`
                        : `is its own time (${plural(its as number, 'beat')} in a bar), and the piece has ${time}: the parts of a piece share its time.`);
                }
                // And it is whole bars long, as the stave saves a tune (its last bar filled with rests): were it not, an
                // ostinato of it would start again part of the way through a bar, and its ties would no longer be its own.
                if (bars && own !== null && isInt(its) && its > 0 && own % its !== 0) {
                    bad(`${at}.music.definition.events`, `last ${plural(own, 'beat')}, which is not a whole number of bars of ${its}: a part written in bars ends at the end of a bar.`);
                }
                // Written pitches have no do: they are steps from middle C, where every board of note cards files them.
                // Filed anywhere else they would be read as a scale's notes, and drawn with its sharps or flats.
                if (m.kind === 'pitch' && m.tonal === 'written' && m.definition.tonic !== WRITTEN_FILED_UNDER) {
                    bad(`${at}.music.definition.tonic`, `must be ${WRITTEN_FILED_UNDER} (middle C) for written pitches: they have no do, and are kept as steps from middle C.`);
                }
            }
            if (isRecord(p.shown) && p.shown.as === 'stave' && m.kind !== 'pitch') bad(`${at}.shown`, 'cannot be the stave: a rhythm has no pitches to write on it.');
            if (isRecord(p.shown) && p.shown.as === 'line' && m.kind !== 'rhythm') bad(`${at}.shown`, 'cannot be one line: a tune has pitches, which a line has no places for.');
        }
        // A tonic of the piece's own for a tune: only a tune that has one can be given another.
        if (p.tonic !== undefined) {
            if (!isRecord(m) || m.kind !== 'pitch') bad(`${at}.tonic`, 'is for a tune: a rhythm has no pitch, and is given none.');
            else if (m.tonal === 'written') bad(`${at}.tonic`, 'is for a tune with a tonic: written pitches have no do to put anywhere else.');
            else if (!inRange(p.tonic, PITCH_LIMITS.tonic)) bad(`${at}.tonic`, `must be a MIDI note number from ${PITCH_LIMITS.tonic.min} to ${PITCH_LIMITS.tonic.max} (60 is middle C).`);
            else if (isRecord(m.definition) && p.tonic === m.definition.tonic) bad(`${at}.tonic`, 'is where the tune\'s own music has it already: it is left out for a tune that sounds where it was made.');
        }

        const from = p.from;
        if (from !== null) {
            if (!isRecord(from)) bad(`${at}.from`, 'must say where the part was brought from, or be null.');
            else {
                for (const key of Object.keys(from)) if (!SOURCE_KEYS.includes(key)) bad(`${at}.from.${key}`, 'is not a part of where a part was brought from.');
                if (!isName(from.set, 40)) bad(`${at}.from.set`, 'must name what it was made as, in lower-case words joined by hyphens.');
                if (!isWords(from.title, 120)) bad(`${at}.from.title`, 'must be some words, up to 120 characters.');
                if (typeof from.digest !== 'string' || !DIGEST.test(from.digest)) bad(`${at}.from.digest`, 'must be "sha256:" and 64 hex digits.');
                if (from.on !== undefined && !isDate(from.on)) bad(`${at}.from.on`, 'must be a date and time, as 2026-12-27T21:00:00.000Z.');
                if (from.file !== undefined && !isWords(from.file, 200)) bad(`${at}.from.file`, 'must be a file\'s name, up to 200 characters.');
            }
        }

        const entry = p.entry;
        let comes: number | null = null;
        let when: WhenShorter | null = null;
        /** How many times it is played, for a part that repeats a set number of times. */
        let times: number | null = null;
        if (!isRecord(entry)) bad(`${at}.entry`, 'must say the beat the part comes in on and what it does where it is shorter than the piece.');
        else {
            for (const key of Object.keys(entry)) if (!ENTRY_KEYS.includes(key)) bad(`${at}.entry.${key}`, 'is not a part of an entry.');
            if (!inRange(entry.at, { min: 0, max: L.beats.max })) bad(`${at}.entry.at`, `must be a whole number of beats from 0 to ${L.beats.max}.`);
            else {
                comes = entry.at;
                if (bars && typeof time === 'number' && comes % time !== 0) bad(`${at}.entry.at`, `must be the first beat of a bar (a multiple of ${time}): a part written in bars comes in on a bar line.`);
            }
            if (!WHEN_SHORTER.includes(entry.whenShorter as WhenShorter)) bad(`${at}.entry.whenShorter`, 'must be "once", "ostinato" or "silent".');
            else when = entry.whenShorter as WhenShorter;
            if (entry.times !== undefined) {
                if (entry.whenShorter !== 'ostinato') bad(`${at}.entry.times`, 'is for a part that repeats ("ostinato"): how many times its music is played.');
                else if (!inRange(entry.times, L.times)) bad(`${at}.entry.times`, `must be a whole number of times from ${L.times.min} to ${L.times.max}, or left out for a part that repeats for as long as the piece lasts.`);
                else times = entry.times;
            }
        }
        if (comes !== null && own !== null && when !== null) {
            if (when === 'ostinato' && times === null) ostinatos.push({ at, from: comes });
            else { ends = true; end = Math.max(end, comes + own * (times ?? 1)); }
        }

        const s = p.sound;
        if (!isRecord(s)) bad(`${at}.sound`, 'must say how the part is heard.');
        else {
            for (const key of Object.keys(s)) if (!SOUND_KEYS.includes(key)) bad(`${at}.sound.${key}`, 'is not a part of a sound.');
            if (!isName(s.voice, 40)) bad(`${at}.sound.voice`, 'must name what plays it, in lower-case words joined by hyphens.');
            if (!inRange(s.volume, L.volume)) bad(`${at}.sound.volume`, `must be a whole number from ${L.volume.min} to ${L.volume.max}.`);
            if (typeof s.muted !== 'boolean') bad(`${at}.sound.muted`, 'must be true or false.');
            if (typeof s.solo !== 'boolean') bad(`${at}.sound.solo`, 'must be true or false.');
        }

        const shown = p.shown;
        if (!isRecord(shown) || (shown.as !== 'cards' && shown.as !== 'stave' && shown.as !== 'line')) bad(`${at}.shown`, 'must be cards, the stave or one line.');
        else if (shown.as === 'line') {
            for (const key of Object.keys(shown)) if (key !== 'as') bad(`${at}.shown.${key}`, 'is not a part of a line.');
            // Told of a line in a piece of version 1, an older build would call the piece damaged, and not newer than it is.
            if (raw.version === 1) bad(`${at}.shown`, 'is one line, which a piece of version 1 has not: it is a piece of version 2.');
        }
        else if (shown.as === 'cards') {
            for (const key of Object.keys(shown)) if (key !== 'as' && key !== 'set') bad(`${at}.shown.${key}`, 'is not a part of cards.');
            if (!isName(shown.set, 40)) bad(`${at}.shown.set`, 'must name the cards, in lower-case words joined by hyphens.');
        } else {
            for (const key of Object.keys(shown)) if (key !== 'as' && key !== 'colours' && key !== 'names') bad(`${at}.shown.${key}`, 'is not a part of a stave.');
            if (typeof shown.colours !== 'boolean') bad(`${at}.shown.colours`, 'must be true or false.');
            if (typeof shown.names !== 'boolean') bad(`${at}.shown.names`, 'must be true or false.');
        }
    }

    // What holds the parts together. It is said only of parts that are themselves sound: one fault is not said twice.
    if (problems.length === 0) {
        // A piece in bars goes on to the end of the bar its longest part ends in (lengthOf).
        if (typeof time === 'number') end = wholeBars(end, time);
        /** How long the piece is: as a teacher said, or as its parts that end by themselves make it. Null where neither says. */
        let length: number | null = ends ? end : null;
        if (typeof said === 'number') {
            if (typeof time === 'number' && said % time !== 0) bad('ends', `is ${plural(said, 'beat')}, which is not a whole number of bars of ${time}: a piece in bars ends at the end of a bar.`);
            else if (said < end) bad('ends', `is ${plural(said, 'beat')}, and the parts that end by themselves take ${plural(end, 'beat')}: a piece does not end before they have.`);
            else length = said;
        } else if (!ends) {
            bad('parts', 'must have a part that does not repeat without end, or the piece must say how long it is (ends): the piece ends where its longest such part does, and a piece of ostinatos alone would have no end.');
        }
        if (problems.length === 0 && length !== null) {
            for (const o of ostinatos) if (o.from >= length) bad(`${o.at}.entry.at`, `is beat ${o.from}, and the piece has ended by then (it is ${plural(length, 'beat')} long): an ostinato does not make the piece longer.`);
            if (isInt(raw.tempo) && isInt(raw.countIn) && (raw.countIn + length) * 60 / raw.tempo > L.seconds) {
                bad('parts', `make the piece run longer than ${L.seconds} seconds.`);
            }
        }
    }
    return problems;
}

/** The arrangement, or an ArrangementError listing everything wrong with it. */
export function parseArrangement(raw: unknown): Arrangement {
    const problems = validateArrangement(raw);
    if (problems.length > 0) throw new ArrangementError(problems);
    return raw as Arrangement;
}

// ---- The timeline ----

/** How many beats a part's own music lasts, once through. */
export const ownBeats = (part: Pick<Part, 'music'>): number => part.music.definition.events.reduce((n: number, e: { readonly beats: number }) => n + e.beats, 0);

/** How many times a part's music is played: once, unless it repeats; then as many times as it says, or without end (for as long as the piece lasts). */
export const passesOf = (part: Pick<Part, 'entry'>): number => (part.entry.whenShorter !== 'ostinato' ? 1 : part.entry.times ?? Infinity);

/** The beat a part's music ends on by itself, played as many times as it is: null for a part that repeats for as long as the piece lasts. */
export function endsBy(part: Pick<Part, 'entry' | 'music'>): number | null {
    const passes = passesOf(part);
    return passes === Infinity ? null : part.entry.at + ownBeats(part) * passes;
}

/** The beat the last part to finish ends on, of the parts that end by themselves: one that repeats for as long as the piece lasts goes on as long as the others do, so it is not counted. */
export function lastEndOf(arr: Pick<Arrangement, 'parts'>): number {
    return arr.parts.reduce((end, p) => Math.max(end, endsBy(p) ?? 0), 0);
}

/**
 * How many beats the piece lasts: as a teacher said (`ends`); or to the end of its longest part that ends by itself, and
 * in a piece with bars, on to the end of that bar. A piece in bars is whole bars long: its beat, its ostinatos and the
 * parts that rest go on to the bar line, and a part that plays once has finished where its own music ends (`findingsOf`
 * says where that is short of it).
 */
export function lengthOf(arr: Timeline): number {
    if (arr.ends !== undefined) return arr.ends;
    const end = lastEndOf(arr);
    return arr.time === null ? end : wholeBars(end, arr.time);
}

/** An event of a part where it falls in the piece. */
export interface PlacedEvent {
    /** The event's own name in its part's music. */
    readonly id: string;
    /** Which time through its music this is: 0 the first, and more only in an ostinato. */
    readonly pass: number;
    /** The beat it starts on: 0 is the piece's first beat. */
    readonly at: number;
    /** The beats it lasts here: its own, but for an ostinato's last event where the piece ends first, which stops with the piece. */
    readonly beats: number;
    /** Where its sounds fall, as parts of a beat from its start, earliest first: a rhythm's own; a note's one, at its start; none for a rest. */
    readonly onsets: readonly Fraction[];
    /**
     * A note's scale point in its part's own music, 1 (do) to 7 (ti); null for a rest, for every event of a rhythm, and
     * for a broken beat, whose notes each have their own (`notes`).
     */
    readonly degree: number | null;
    readonly octave: number;
    /** The notes of a tune's broken beat, one for each of `onsets`; left out for every other event. */
    readonly notes?: readonly BrokenNote[];
}

const AT_START: readonly Fraction[] = [[0, 1]];

/** A part's events as one shape, whichever music it is: a note sounds once, at its start, and a broken beat on each of its notes. */
function eventsOf(music: PartMusic): Omit<PlacedEvent, 'pass' | 'at'>[] {
    if (music.kind === 'rhythm') return music.definition.events.map((e) => ({ id: e.id, beats: e.beats, onsets: e.onsets, degree: null, octave: 0 }));
    return music.definition.events.map((e) => (isBroken(e)
        ? { id: e.id, beats: e.beats, onsets: e.notes.map((n) => n.at), degree: null, octave: 0, notes: e.notes }
        : { id: e.id, beats: e.beats, onsets: e.degree === null ? [] : AT_START, degree: e.degree, octave: e.octave }));
}

/** The notes of a broken beat that are heard where the piece ends `beats` into it: those that start by then, the last held no longer than the piece goes on. */
const notesUpTo = (notes: readonly BrokenNote[], beats: number): BrokenNote[] => notes
    .filter((n) => quarters(n.at) < beats * 4)
    .map((n) => (quarters(n.at) + quarters(n.lasts) <= beats * 4 ? n : { ...n, lasts: ofQuarters(beats * 4 - quarters(n.at)) }));

/**
 * A part's events where they fall in the piece, in order: its music once from the beat it comes in on, and for an
 * ostinato again, as many times as it says or to the end of the piece. No event is split or joined. The one that is
 * ever cut is the last of an ostinato, where the piece ends part of the way through it: it stops with the piece, and a
 * sound of it that would fall after the end is left out.
 */
export function placedEvents(arr: Timeline, part: Part): PlacedEvent[] {
    const end = lengthOf(arr);
    const events = eventsOf(part.music);
    const own = events.reduce((n, e) => n + e.beats, 0);
    const out: PlacedEvent[] = [];
    if (own === 0) return out;
    const passes = passesOf(part);
    for (let pass = 0, from = part.entry.at; pass < passes && from < end; pass++, from += own) {
        let at = from;
        for (const e of events) {
            if (at >= end) break;
            const beats = Math.min(e.beats, end - at);
            const onsets = beats === e.beats ? e.onsets : e.onsets.filter(([n, d]) => n < beats * d);
            out.push({ id: e.id, pass, at, beats, onsets, degree: e.degree, octave: e.octave, ...(e.notes ? { notes: beats === e.beats ? e.notes : notesUpTo(e.notes, beats) } : {}) });
            at += e.beats;
        }
    }
    return out;
}

/** Where a part's music lies in the piece. */
export interface Placement {
    /** The beat it comes in on. Before it the part is waiting, which is not resting: no rest of its music is there. */
    readonly from: number;
    /** The beat after the last it plays or rests through: where its music ends for a part that plays it once or a set number of times, and the piece's end for one that repeats or rests to it. */
    readonly to: number;
    /** The beats it starts again on, in order: none unless it repeats. */
    readonly repeats: readonly number[];
}

/**
 * Where a part's music lies in the piece: from the beat it comes in on to where it has finished, and each beat it starts
 * again on. These are the arrangement's, and none of them is in the part's music: waiting, repeating and having finished
 * change nothing of the phrase that was brought in.
 */
export function placementOf(arr: Timeline, part: Part): Placement {
    const end = lengthOf(arr);
    const own = ownBeats(part);
    const from = Math.min(part.entry.at, end);
    const passes = passesOf(part);
    const repeats: number[] = [];
    if (own > 0) for (let pass = 1, at = part.entry.at + own; pass < passes && at < end; pass++, at += own) repeats.push(at);
    const stops = endsBy(part);
    return { from, to: part.entry.whenShorter === 'silent' || stops === null ? end : Math.min(end, stops), repeats };
}

/** What a part is doing on a beat of the piece. */
export type PartState = 'waiting' | 'playing' | 'resting' | 'ended';

/**
 * What a part is doing on a beat of the piece (0 is its first): waiting to come in; playing its music; resting to the
 * end, where that was chosen for a part that is shorter; or ended, where it plays once and has finished.
 */
export function stateAt(arr: Timeline, part: Part, beat: number): PartState {
    if (beat < part.entry.at) return 'waiting';
    const stops = endsBy(part);
    if (stops === null || beat < stops) return beat < lengthOf(arr) ? 'playing' : 'ended';
    return part.entry.whenShorter === 'silent' && beat < lengthOf(arr) ? 'resting' : 'ended';
}

/**
 * How each beat of the count-in is counted, in order: as its bar is, up from one, so that the piece starts on the next
 * 1 (a count-in of four in a piece of three is "3, 1, 2, 3"); and one to its last where the piece has no bars.
 */
export function countedAs(arr: Pick<Arrangement, 'countIn' | 'time'>): number[] {
    const time = arr.time;
    return Array.from({ length: arr.countIn }, (_, i) => (time === null ? i + 1 : ((((i - arr.countIn) % time) + time) % time) + 1));
}

/**
 * The piece's beat in seconds: a click on every beat, the count-in included, and where it ends. The first beat of each
 * bar is accented where the piece has bars, counted from its first beat as a rhythm's are; a piece with no time has no
 * accent, since no beat of it is the first of anything. Its `events` are empty: each part's are its own (timedEvents).
 */
export function scheduleOf(arr: Pick<Arrangement, 'tempo' | 'countIn'> & Timeline): Schedule {
    const beatSeconds = 60 / arr.tempo;
    const totalBeats = arr.countIn + lengthOf(arr);
    const clicks: Click[] = [];
    for (let beat = 0; beat < totalBeats; beat++) clicks.push({ beat, at: beat * beatSeconds, accent: arr.time !== null && (beat - arr.countIn) % arr.time === 0 });
    return { beatSeconds, events: [], clicks, totalBeats, endsAt: totalBeats * beatSeconds };
}

/** A placed event in seconds from the start of the track (the count-in comes first). */
export interface TimedEvent extends PlacedEvent {
    readonly start: number;
    readonly end: number;
    /** Seconds from the start of the track to each of its sounds. */
    readonly sounds: readonly number[];
}

/**
 * A part's events in seconds from the start of the track. Every time is worked out from the whole beats before it and
 * the event's own fraction, at the piece's one tempo, as a rhythm's are (schedule, rhythm.ts): no part drifts from
 * another, whatever their lengths.
 */
export function timedEvents(arr: Pick<Arrangement, 'tempo' | 'countIn'> & Timeline, part: Part): TimedEvent[] {
    const beatSeconds = 60 / arr.tempo;
    return placedEvents(arr, part).map((e) => {
        const startBeat = arr.countIn + e.at;
        return {
            ...e,
            start: startBeat * beatSeconds,
            end: (startBeat + e.beats) * beatSeconds,
            sounds: e.onsets.map(([n, d]) => (startBeat + n / d) * beatSeconds),
        };
    });
}

/**
 * The beat that a frame of a video of the piece shows, at `fps` frames a second (0 is the first frame): the one sounding
 * in the middle of the frame's time, so what is seen changes no more than half a frame from its click. Below 0 is the
 * count-in, -1 its last beat; the piece's length is its end, for as long as the last sounds ring.
 *
 * It is worked out in whole numbers from the tempo, and not from a time in seconds, which would be rounded: a frame whose
 * middle falls just where one beat gives way to the next shows the beat before, at every tempo.
 */
export function beatOfFrame(arr: Pick<Arrangement, 'tempo' | 'countIn'> & Timeline, frame: number, fps: number): number {
    return Math.min(Math.ceil(((2 * frame + 1) * arr.tempo) / (120 * fps)) - 1 - arr.countIn, lengthOf(arr));
}

// ---- What is heard ----

/** A choice of what to hear, over what the parts say of themselves: one part alone, or every part but one (to play it oneself). */
export type Hear = { readonly only: string } | { readonly without: string } | null;

/**
 * How loud each part is heard, from 0 (not at all) to 1, by its id.
 *
 * With no choice, the parts say: a muted part is not heard, and while any part is marked solo only those marked are.
 * `only` hears one part and no other, muted or not: it was asked for by name. `without` hears every other part that is
 * not muted, whatever is marked solo, and not the one named: the rest of the band, for the group that plays that part.
 *
 * A name that is no part's is refused (an ArrangementError). Taken as it stood it would be silence for `only` and the
 * whole piece for `without`, and a resource for a group would be made of neither without a word.
 */
export function levelsOf(arr: Pick<Arrangement, 'parts'>, hear: Hear = null): Map<string, number> {
    const named = hear === null ? null : 'only' in hear ? hear.only : hear.without;
    if (named !== null && !arr.parts.some((p) => p.id === named)) {
        throw new ArrangementError([{ path: 'hear', message: `names "${String(named).slice(0, 64)}", which is no part of this piece.` }]);
    }
    const anySolo = arr.parts.some((p) => p.sound.solo && !p.sound.muted);
    const out = new Map<string, number>();
    for (const p of arr.parts) {
        let heard: boolean;
        if (hear === null) heard = !p.sound.muted && (!anySolo || p.sound.solo);
        else if ('only' in hear) heard = p.id === hear.only;
        else heard = p.id !== hear.without && !p.sound.muted;
        out.set(p.id, heard ? p.sound.volume / 100 : 0);
    }
    return out;
}

// ---- What a teacher should be told ----

/** Something true of an arrangement that a teacher should be told. It is not a fault: the arrangement is played as it is. */
export interface Finding {
    readonly code: 'keys-differ' | 'ends-with-its-bar' | 'count-in-part-bar' | 'ostinato-cut-short' | 'ostinato-ends-part-way';
    /** The parts it is about, by id: none where it is about the piece. */
    readonly parts: readonly string[];
    readonly message: string;
}

/**
 * The pitch a tune's tonic sounds on in this piece (a MIDI note number): where a teacher has put it, or where its own
 * music has it. Null for a rhythm, which has no pitch, and for written pitches, which have no do.
 */
export function tonicOf(part: Pick<Part, 'music' | 'tonic'>): number | null {
    if (part.music.kind !== 'pitch' || part.music.tonal === 'written') return null;
    return part.tonic ?? part.music.definition.tonic;
}

/**
 * A part's music as it sounds in this piece: its own, and for a tune whose tonic a teacher has put somewhere else, the
 * same notes of the same scale from that tonic. The part's own music is not changed by this, or by anything.
 */
export function musicAsPlayed(part: Pick<Part, 'music' | 'tonic'>): PartMusic {
    const m = part.music;
    if (m.kind !== 'pitch' || m.tonal === 'written' || part.tonic === undefined) return m;
    return { ...m, definition: { ...m.definition, tonic: part.tonic } };
}

/** A tune's tonic in words: the key it is in, and whether that is this piece's doing. A board of bells says no more than the key's name, not that it is major. Written pitches have none. */
const tonalWords = (part: Part): string | null => {
    const tonic = tonicOf(part);
    if (tonic === null || part.music.kind !== 'pitch') return null;
    const here = part.tonic !== undefined ? ' here' : '';
    return `"${part.name}" is in ${keyName(tonic)}${part.music.tonal === 'key' ? ' major' : ''}${here}`;
};

/** How many keys the tunes of a piece are in, in words: two at the least where it is said, and twelve are all there are. */
const KEYS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'] as const;

/**
 * What a teacher should be told of an arrangement, in the order of its parts. Each is one short sentence or two, of what
 * is so and no more: it stands on a page of pictures (the owner, 28 December 2026: pictures before words).
 *
 * - Its tunes are not in one key. Each is said, and none is moved: a part sounds where its own music puts it, and only
 *   the teacher can change that. That they sound ill together is not said, since it need not be so. A rhythm has no
 *   key, and written pitches have no do, so neither is counted.
 * - A piece in bars whose last part finishes part of the way through a bar goes on to the end of that bar.
 * - A count-in that is not whole bars starts part of the way through one: how it will be counted is said.
 * - An ostinato is longer than the rest of the piece, so it is never played once through.
 * - An ostinato is part of the way through its pattern when the piece ends.
 */
export function findingsOf(arr: Pick<Arrangement, 'countIn'> & Timeline): Finding[] {
    const out: Finding[] = [];
    const keyed = arr.parts.filter((p) => tonicOf(p) !== null);
    const classes = new Set(keyed.map((p) => ((tonicOf(p)! % 12) + 12) % 12));
    if (classes.size > 1) {
        out.push({
            code: 'keys-differ', parts: keyed.map((p) => p.id),
            message: `${KEYS[classes.size]} keys: ${keyed.map((p) => tonalWords(p)).join('; ')}.`,
        });
    }
    const end = lengthOf(arr);
    if (arr.time !== null) {
        const last = lastEndOf(arr);
        // Said only where the bar line is what ended the piece: an ending a teacher chose needs no telling.
        if (last < end && arr.ends === undefined) {
            const longest = arr.parts.filter((p) => endsBy(p) === last);
            out.push({
                code: 'ends-with-its-bar', parts: longest.map((p) => p.id),
                message: `The piece goes on to the end of bar ${end / arr.time}: ${longest.map((p) => `"${p.name}"`).join(' and ')} ${longest.length === 1 ? 'ends' : 'end'} ${plural(end - last, 'beat')} before.`,
            });
        }
        if (arr.countIn % arr.time !== 0) {
            out.push({
                code: 'count-in-part-bar', parts: [],
                message: `A count-in of ${plural(arr.countIn, 'beat')} is counted "${countedAs(arr).join(', ')}". The piece starts on the next 1.`,
            });
        }
    }
    for (const p of arr.parts) {
        // Of the parts that repeat for as long as the piece lasts: one that repeats a set number of times ends by itself.
        if (passesOf(p) !== Infinity) continue;
        const own = ownBeats(p);
        const room = end - p.entry.at;
        if (own === 0 || room <= 0) continue;
        if (room < own) {
            out.push({ code: 'ostinato-cut-short', parts: [p.id], message: `"${p.name}" is ${plural(own, 'beat')} long and has only ${room} before the piece ends.` });
        } else if (room % own !== 0) {
            out.push({ code: 'ostinato-ends-part-way', parts: [p.id], message: `"${p.name}" stops ${plural(room % own, 'beat')} into its pattern, as the piece ends.` });
        }
    }
    return out;
}
