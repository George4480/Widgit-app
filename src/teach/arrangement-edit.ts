// Changing an arrangement (src/music/arrangement.ts), one step at a time, as its page does (src/ensemble/page.ts).
//
// Each step takes an arrangement and gives a new one, whole and valid, or says in a teacher's words why it cannot be
// done, naming the part that is in the way where one is. Nothing is changed in place, so a step that is refused leaves
// everything as it was, and the page can keep each arrangement it has shown. A step that would change nothing gives
// back the arrangement it was given, so the page has nothing new to keep.
//
// The rules that hold the parts of a piece together are the model's (validateArrangement), and every step ends by asking
// it. What is here is what to do about them, said before the model has to refuse:
//
//   - The first board brought in starts the piece: its tempo, count-in and beat are the piece's, and its time where it is
//     written in bars. A board of cards has no bars, so a piece begun with one has none until a tune written in bars joins
//     it or a teacher chooses a time.
//   - A tune written in bars keeps its bars. It joins a piece of its own time, or one with no other part written in bars,
//     which takes its time. While a part is written in bars the piece's time is that part's (inherited, and not to be
//     chosen); with none, it is whatever a teacher chose for the piece, or none. A tune in another time is refused, and
//     nothing of either is rewritten.
//   - A new part comes in on the first beat and plays once. Nothing repeats until a teacher says so.
//   - A piece ends when its parts that end by themselves have. A teacher may say that it ends later. Where every part
//     repeats for as long as the piece lasts, the piece keeps the length it had, as an ending that is said, and the
//     step says so: nothing is refused for want of an ending. An ending that was said is moved out, and that is said
//     too, where a part moved later or made longer would not have finished by it. Nothing is ever cut off.
//   - A tune sounds where it was made. Its tonic may be put where another part's is, for this piece, by a teacher's
//     choice and no other way; its own music is not changed, and the choice to put it back is always there.
//   - A part is named by the name of the file it was brought from, where a teacher gave it one of its own, and
//     otherwise by what it is ("Rhythm", "Bells", "Tune"); a name already taken is given a number.
//   - A part whose board has been changed where it was made is given that board's music when a teacher says so, and in no
//     other way: that part alone. What is the piece's own of it (its name and lane, where it comes in, what it does when
//     its music ends, how loud it is) stays, and whatever else has to change with its music is said.
//
// Pure: no page, no file. The page reads a file and gives its board's music here.

import {
    ARRANGEMENT_LIMITS, endsBy, lengthOf, ownBeats, passesOf, placementOf, tonicOf, validateArrangement, versionOf,
    type Arrangement, type Part, type Representation, type WhenShorter,
} from '../music/arrangement';
import { KEYS, KEY_RANGE, PITCH_LIMITS, keyName } from '../music/pitch';
import type { BoardResource } from '../project/resources';
import { PartError, alike, boardOf, inSolfa, laneOf, partOf } from './arrangement';
import { staveKeyFor } from './board-stave';
import { INSTRUMENTS } from './instruments';
import { PITCH_SOUNDS } from './pitch-sounds';
import { RESOURCE_SETS, resourceSetFor } from './resource-sets';

/** A step's result: the arrangement as it now is, with anything else that changed said (`note`); or why it was not done. */
export type Edit =
    | { readonly ok: true; readonly arr: Arrangement; readonly note?: string }
    | { readonly ok: false; readonly why: string };

const done = (arr: Arrangement, note?: string): Edit => (note === undefined ? { ok: true, arr } : { ok: true, arr, note });
const refused = (why: string): Edit => ({ ok: false, why });

/** What a new piece is called until a teacher names it. */
export const PIECE_TITLE = 'My piece';
/** The longest a part's name and a piece's title may be (the model's). */
export const NAME_MOST = 60;
export const TITLE_MOST = 120;
/** The times a teacher may choose for a piece: the ones a stave is written in. Null is a piece with no bars. */
export const TIMES: readonly (number | null)[] = [null, 2, 3, 4];
/** What a part does when its music ends before the piece does, as a teacher chooses it (the owner's words, 28 December 2026). */
export const WHEN_WORDS: readonly { readonly value: WhenShorter; readonly label: string }[] = [
    { value: 'once', label: 'Play once' },
    { value: 'ostinato', label: 'Repeat' },
    { value: 'silent', label: 'Play once, then show rests' },
];

const beats = (n: number): string => `${n} beat${n === 1 ? '' : 's'}`;
const inABar = (time: number): string => `${beats(time)} in a bar`;
const timesSaid = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** Where a beat is, as a teacher counts it: "bar 2, beat 1" in a piece with bars, "beat 5" in one with none. Beat 0 is the piece's first. */
export const beatSaid = (arr: Pick<Arrangement, 'time'>, beat: number): string =>
    (arr.time === null ? `beat ${beat + 1}` : `bar ${Math.floor(beat / arr.time) + 1}, beat ${(beat % arr.time) + 1}`);

/** Where a piece of `length` beats ends: "after bar 2" in a piece with bars, "after beat 8" in one with none. */
export const endSaid = (arr: Pick<Arrangement, 'time'>, length: number): string =>
    (arr.time === null ? `after beat ${length}` : `after bar ${Math.ceil(length / arr.time)}`);

/** A copy of an object with one of its keys left out. */
function without<T extends object, K extends keyof T>(value: T, key: K): T {
    const copy = { ...value };
    delete copy[key];
    return copy;
}

/** Whether a piece has a part that ends by itself: without one, only an ending that is said gives it a length. */
const hasEnder = (arr: Pick<Arrangement, 'parts'>): boolean => arr.parts.some((p) => endsBy(p) !== null);
/** How long the piece's parts that end by themselves make it, whatever ending is said: nothing where none ends by itself. */
const naturalEnd = (arr: Pick<Arrangement, 'parts' | 'time'>): number => lengthOf({ parts: arr.parts, time: arr.time });
const toBarLine = (arr: Pick<Arrangement, 'time'>, length: number): number => (arr.time === null ? length : Math.ceil(length / arr.time) * arr.time);

/** What a step did to how the parts repeat, for the piece's ending to be settled by (settled). */
interface Repeats {
    /** The piece as it was before the step. */
    readonly before: Arrangement;
    /** The part the step set to repeat until the piece ends, where it did: a part that repeats never makes the piece shorter. */
    readonly made?: Part;
}

/**
 * A piece's ending kept true as its parts change, with what was done about it to be said:
 *
 *  - an ending that was said is moved out to where the last part that ends by itself has finished, and to a bar line:
 *    nothing is cut off by it;
 *  - after a step that changes how the parts repeat (`repeats`), an ending that says no more than the parts do is no
 *    longer said: the piece ends when its parts have finished, and is as long as they are from then on;
 *  - a piece left with no part that ends by itself and no ending said keeps the length it had, as an ending that is
 *    said; so does one whose shortening would leave a repeating part coming in after its end; and so does one that a
 *    part set to repeat would have made shorter: "Repeat" asks for more of a part, never for less of it.
 */
function settled(arr: Arrangement, repeats?: Repeats): { readonly arr: Arrangement; readonly note?: string } {
    if (arr.ends !== undefined) {
        const natural = naturalEnd(arr);
        const ends = toBarLine(arr, Math.max(arr.ends, natural));
        const moved = ends === arr.ends ? undefined
            : natural > arr.ends ? `The piece now ends ${endSaid(arr, ends)}, so that every part has finished.`
            : `The piece now ends ${endSaid(arr, ends)}: a piece with bars ends at the end of a bar.`;
        // (With no part that ends by itself there is nothing for the ending to agree with: `natural` is 0.)
        if (repeats !== undefined && natural >= ends) return { arr: without(arr, 'ends'), note: moved };
        return ends === arr.ends ? { arr } : { arr: { ...arr, ends }, note: moved };
    }
    if (repeats === undefined) return { arr };
    const kept = toBarLine(arr, lengthOf(repeats.before));
    // Told among a part's own settings, so it says whose the list is.
    const change = 'You can change that in the piece\'s Settings, under "Ends".';
    if (!hasEnder(arr)) return { arr: { ...arr, ends: kept }, note: `Every part repeats now, so the piece still ends ${endSaid(arr, kept)}. ${change}` };
    const late = arr.parts.find((p) => endsBy(p) === null && p.entry.at >= naturalEnd(arr));
    if (late) return { arr: { ...arr, ends: kept }, note: `The piece still ends ${endSaid(arr, kept)}, as "${late.name}" comes in on ${beatSaid(arr, late.entry.at)}. ${change}` };
    if (repeats.made !== undefined && naturalEnd(arr) < kept) {
        return { arr: { ...arr, ends: kept }, note: `The piece still ends ${endSaid(arr, kept)}: "${repeats.made.name}" repeating does not make it shorter. ${change}` };
    }
    return { arr };
}

/**
 * An arrangement as the model takes it, or why not. What the steps here refuse in their own words never reaches this;
 * what does is said as the model says it (a piece too long to play, most often). Its ending is settled first: `repeats`
 * is given by the steps that change how the parts repeat, which can leave it with nothing to say where it ends. And it
 * says the version its parts need, which a step may have changed either way.
 */
function checked(next: Arrangement, said?: string, repeats?: Repeats): Edit {
    const { arr: its, note: also } = settled(next, repeats);
    const arr = { ...its, version: versionOf(its) };
    const note = [said, also].filter((n): n is string => n !== undefined).join(' ') || undefined;
    const problems = validateArrangement(arr);
    if (problems.length === 0) return done(arr, note);
    const tooLong = problems.find((p) => p.path === 'parts' && p.message.includes('longer than'));
    if (tooLong) return refused(`That would make the piece longer than ${ARRANGEMENT_LIMITS.seconds / 60} minutes at this tempo, which is the longest a piece may be.`);
    // A part that repeats and would come in after the piece had ended. It is named, with where it comes in and where
    // the piece would end: it is not always the part the step was about (taking another part out, or bringing one in
    // earlier, can leave it there).
    const late = problems.find((p) => p.message.includes('the piece has ended by then'));
    if (late) {
        const part = arr.parts[Number(/^parts\[(\d+)\]/.exec(late.path)?.[1] ?? -1)];
        const end = lengthOf(arr);
        if (!part) return refused('A part that repeats would come in after the piece has ended. Bring it in earlier, or let it play once, first.');
        return refused(`"${part.name}" repeats and comes in on ${beatSaid(arr, part.entry.at)}, and the piece would then end ${endSaid(arr, end)}: "${part.name}" would never be heard. Bring "${part.name}" in earlier, or let it play once, first.`);
    }
    return refused(`That cannot be done: ${problems[0].path} ${problems[0].message}`);
}

const withPart = (arr: Arrangement, id: string, change: (part: Part) => Part): Arrangement => ({ ...arr, parts: arr.parts.map((p) => (p.id === id ? change(p) : p)) });
const found = (arr: Arrangement, id: string): Part | undefined => arr.parts.find((p) => p.id === id);
const NO_PART = 'That part is not in the piece any more.';

// ---- Bringing a board in ----

/** What a part is called from what it is, where its file gives it no name of its own. */
const KIND_NAMES: Readonly<Record<string, string>> = {
    rhythm: 'Fruit', syllables: 'Rhythm', pitch: 'Bells', handsigns: 'Hand signs', notation: 'Stave cards', pitches: 'Note cards',
};

/**
 * A file's name as a teacher would say it. Save writes a board as its title with "_project.json" after it, and Save
 * all as its title with ".seesong", each with an underscore wherever the title has anything but a letter, a digit, a
 * hyphen or an underscore (index.tsx, projectFileBase); a browser adds " (2)" to a name it already has. Here the
 * ending, "_project" and that number are taken off, and the underscores are spaces again.
 */
const fileBase = (file: string): string => file
    .replace(/\.(json|seesong)$/i, '')
    .replace(/[\s_]*\(\d+\)$/, '')
    .replace(/_project$/i, '')
    .replace(/[\s_]+/g, ' ')
    .trim();

/** A name with nothing but its letters and digits, in lower case: two names that differ only in what Save does to a title are the same. */
const plain = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The titles Create gives its boards before a teacher names them ("My Syllable board"): one for each kind, and none of them a name of a board's own. */
const USUAL_TITLES: ReadonlySet<string> = new Set(RESOURCE_SETS.map((set) => plain(set.boardTitle)));

/** What Save calls the file of a project that has no title yet, as a board has none until its video is made (index.tsx, projectFileBase). */
const NO_TITLE = plain('see-song');

/**
 * What a part brought from a board is called.
 *
 * Its file's name, where that is a name of its own: as the board's own title has it, where the file is named after the
 * title (Save keeps a title's letters and digits and nothing else of it), and as the file has it where a teacher has
 * named the file something else. With no file, or one whose name says nothing, the board's title, where that is a name
 * of its own. A board still under the title Create gives every board of its kind ("My Syllable board") has no name of
 * its own, whatever its file is called after it: it is called what it is.
 */
export function nameFor(resource: BoardResource, file?: string): string {
    const kind = resource.stave ? 'Tune' : (Object.hasOwn(KIND_NAMES, resource.set) ? KIND_NAMES[resource.set] : 'Part');
    const own = (name: string): boolean => plain(name) !== '' && !USUAL_TITLES.has(plain(name));
    const title = String(resource.definition.title ?? '').replace(/\s+/g, ' ').trim();
    const given = file === undefined ? '' : fileBase(file);
    const base = plain(given) === NO_TITLE ? '' : given;
    if (own(base)) return (plain(base) === plain(title) ? title : base).slice(0, NAME_MOST).trim();
    if (own(title) && plain(base) === '') return title.slice(0, NAME_MOST).trim();
    return kind;
}

/**
 * A name no other part has: itself, or with the first number from 2 that makes it so, kept within the longest a name may
 * be. A number this gave is counted on from: a copy of "Drum 2", beside "Drum", is "Drum 3", not "Drum 2 2". A number
 * that is the teacher's own is left alone, and is known by the name before it not being a part's: a second "Group 1" is
 * "Group 1 2", never "Group 2", which would be another group's name.
 */
export function freeName(parts: readonly Pick<Part, 'name'>[], name: string): string {
    const taken = new Set(parts.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    const numbered = /^(.*\S) (\d{1,3})$/.exec(name);
    const ours = numbered !== null && Number(numbered[2]) >= 2 && taken.has(numbered[1].toLowerCase());
    const stem = ours ? numbered[1] : name;
    for (let n = ours ? Number(numbered[2]) + 1 : 2; ; n++) {
        const tail = ` ${n}`;
        const next = `${stem.slice(0, NAME_MOST - tail.length).trimEnd()}${tail}`;
        if (!taken.has(next.toLowerCase())) return next;
    }
}

/** An id no part of the piece has: `part-` and one more than the largest number among the ids in use. */
export function freeId(parts: readonly Pick<Part, 'id'>[]): string {
    const most = parts.reduce((n, p) => { const m = /^part-(\d+)$/.exec(p.id); return m ? Math.max(n, Number(m[1])) : n; }, 0);
    return `part-${most + 1}`;
}

export interface Bringing {
    /** The name of the file the board came from, as the teacher has it. */
    readonly file?: string;
    /** When it is brought in (an ISO date and time). */
    readonly on?: string;
    /** The id a piece begun with this board is given. */
    readonly pieceId?: string;
}

/**
 * A board's music brought into a piece as a new part, the last of its lanes; or, with no piece yet, the piece it begins.
 * The board is read and not touched: the part is a copy (partOf).
 */
export function addPart(arr: Arrangement | null, resource: BoardResource, bringing: Bringing = {}): Edit {
    const parts = arr?.parts ?? [];
    if (parts.length >= ARRANGEMENT_LIMITS.parts.max) return refused(`A piece holds up to ${ARRANGEMENT_LIMITS.parts.max} parts, and this one has them.`);
    let part: Part;
    try {
        part = partOf(resource, {
            id: freeId(parts), name: freeName(parts, nameFor(resource, bringing.file)),
            ...(bringing.on !== undefined ? { on: bringing.on } : {}),
            ...(bringing.file !== undefined && bringing.file.trim() !== '' ? { file: bringing.file.slice(0, 200) } : {}),
        });
    } catch (e) {
        if (e instanceof PartError) return refused(e.message);
        throw e;
    }
    const its = part.music.bars ? part.music.definition.beatsPerBar : null;
    if (arr === null) {
        const d = resource.definition;
        return checked({
            version: versionOf({ parts: [part] }), id: bringing.pieceId ?? 'my-piece', title: PIECE_TITLE,
            tempo: d.tempo, countIn: d.countIn, time: its, beat: resource.sound.beat, parts: [part],
        });
    }
    if (its === null || its === arr.time) return checked({ ...arr, parts: [...arr.parts, part] });
    // A tune written in bars, in a time that is not the piece's.
    const fixed = timeFixedBy(arr);
    if (fixed) return refused(`This tune is written in ${inABar(its)}, and "${fixed.name}" in ${inABar(arr.time!)}. The parts of a piece share its time, so the two cannot be in one piece. Neither has been changed.`);
    return checked({ ...arr, time: its, parts: [...arr.parts, part] }, `The piece is now in ${inABar(its)}, as "${part.name}" is written.`);
}

/**
 * The piece with one part's music as its board has it now: the part was opened on the page it was made on, changed there
 * and sent back (the owner, 28 December 2026: only when a teacher says so, and no other piece with it).
 *
 * The part is a copy of the board's music, as every part is (partOf). What the board says of it is the board's: its notes
 * and rests, its key, what it is played on, and on the stave its colours and names. What the piece says of it stays: its
 * name, its lane, where it comes in, what it does when its music ends, how loud it is and how it is shown. No other
 * part is touched: a copy of this one keeps the music it had.
 *
 * What it is played on, and its colours and names, can be chosen in the piece as well. `before` is the board as its page had
 * it until it was changed there: one of them that is as it was then was not chosen there, and is left as the piece has it.
 *
 * Three things of the piece's own cannot always stay, and each is said where it does not:
 *
 *  - The time. A tune written in another time gives it to the piece, as one brought in does (addPart), and is refused
 *    where another part is written in the time the piece has. It still comes in on the bar it came in on.
 *  - How it is shown, where the new music has no cards for that, or does not fit the stave from where it sounds in this
 *    piece: it is shown as its board shows it.
 *  - A tonic put somewhere else for this piece. It stays while the board's own key is the one it was moved from; a key
 *    chosen on the board is the newer choice, so the tune sounds where its board has it.
 *
 * Its tempo, count-in and steady beat are the piece's in any case, and one that was changed on the board is said to be.
 *
 * `on` is when it was sent. A board whose music is what the part already has changes nothing.
 */
export function updatePart(arr: Arrangement, id: string, resource: BoardResource, on?: string, before?: BoardResource): Edit {
    const was = found(arr, id);
    if (!was) return refused(NO_PART);
    let made: Part, first: Part | null;
    try {
        made = partOf(resource, { id, name: was.name, ...(on !== undefined ? { on } : {}) });
        first = before === undefined ? null : partOf(before, { id, name: was.name });
    } catch (e) {
        if (e instanceof PartError) return refused(e.message);
        throw e;
    }
    // A part goes back only to the page it was made on (boardOf), so what comes from there is of its own kind.
    if (made.from?.set !== was.from?.set) return refused(`That board is not of the kind "${was.name}" was made as. Add it as a part of its own instead.`);
    const notes: string[] = [];

    // Its time, and the bar it comes in on. (A piece with a part written in bars has that part's time.)
    const its = made.music.bars ? made.music.definition.beatsPerBar : arr.time;
    let at = was.entry.at;
    if (its !== arr.time && its !== null && arr.time !== null) {
        const other = arr.parts.find((p) => p.id !== id && p.music.bars);
        if (other) return refused(`"${was.name}" is written in ${inABar(its)} now, and "${other.name}" in ${inABar(arr.time)}. The parts of a piece share its time, so the piece has not been changed.`);
        const bar = at / arr.time;
        at = bar * its;
        notes.push(`The piece is now in ${inABar(its)}, as "${was.name}" is written.`);
        if (bar > 0) notes.push(`It still comes in on bar ${bar + 1}.`);
    }

    // The first of these that its lane can be drawn as: as it was; as its board shows it; and either of those where its
    // own music puts it, if it had been moved for this piece.
    const moved = made.music.kind === 'pitch' && was.music.kind === 'pitch' && made.music.definition.tonic === was.music.definition.tonic ? was.tonic : undefined;
    /** What was chosen on the board, or else what the piece has. */
    const chosen = <T>(there: T, atFirst: T | undefined, here: T): T => (there === atFirst ? here : there);
    const look = first?.shown.as === 'stave' ? first.shown : undefined;
    const kept: Representation = was.shown.as === 'stave' && made.shown.as === 'stave'
        ? { as: 'stave', colours: chosen(made.shown.colours, look?.colours, was.shown.colours), names: chosen(made.shown.names, look?.names, was.shown.names) } : was.shown;
    const voice = chosen(made.sound.voice, first?.sound.voice, was.sound.voice);
    const as = (tonic: number | undefined, shown: Representation): Part => ({
        ...made, entry: { ...was.entry, at }, sound: { ...was.sound, voice }, shown, ...(tonic === undefined ? {} : { tonic }),
    });
    const withIt = (next: Part): Arrangement => ({ ...arr, time: its, parts: arr.parts.map((p) => (p.id === id ? next : p)) });
    const ways = [as(moved, kept), as(moved, made.shown), as(undefined, kept), as(undefined, made.shown)];
    const next = ways.find((way) => laneOf(withIt(way), way).ok) ?? ways[0];
    if (!sameLane(next.shown, kept)) notes.push(`It cannot be shown ${shownSaid(kept)} now, so it is shown as its board shows it.`);
    if (was.tonic !== undefined && next.tonic === undefined) {
        // A key chosen on the board, or a tune that no longer fits from where the piece had put it.
        const why = moved === undefined ? '' : `It cannot be shown ${shownSaid(next.shown)} from ${keyName(moved)} now, so it`;
        notes.push(`${why || 'It'} sounds where its board has it: ${tonalSaid(next)}.`);
    }

    // What was chosen on the board that a part has none of. (Its board was opened with the steady beat heard: boardOf.)
    const [now, had] = [made.music.definition, was.music.definition];
    const own = [now.tempo !== had.tempo && 'tempo', now.countIn !== had.countIn && 'count-in', !resource.sound.beat && 'steady beat'].filter(Boolean);
    if (own.length > 0) notes.push(`The piece keeps its own ${own.length === 1 ? own[0] : `${own.slice(0, -1).join(', ')} and ${own[own.length - 1]}`}.`);

    const note = notes.join(' ') || undefined;
    if (alike({ ...next, from: null }, { ...was, from: null })) return done(arr, note);
    // An ending that was said stays said, moved out where the part is longer now. With none said, a part that is shorter
    // now does not leave one that repeats coming in after the end.
    return checked(withIt(next), note, arr.ends === undefined ? { before: arr } : undefined);
}

/**
 * The piece without a part; null when it was the last, for a piece has at least one. Its time stays what it was, and
 * is the teacher's to choose once no part written in bars is left to fix it. One thing else can change, and is told:
 * where every part left repeats, the first of them plays once from now on, since a piece of ostinatos alone has no end.
 */
export function removePart(arr: Arrangement, id: string): Edit | null {
    const parts = arr.parts.filter((p) => p.id !== id);
    if (parts.length === 0) return null;
    // Where the part taken out was what said where the piece ends, the piece keeps its length, and that is said: the
    // parts that are left are not changed to give it one.
    return checked({ ...arr, parts }, undefined, { before: arr });
}

/**
 * The piece with a second copy of a part, in the lane under it: the same music, sound and way of being shown, coming in
 * where the first does, under a name and an id of its own. Two rhythms, two tunes or several parts of bells are as much
 * a piece as one of each.
 */
export function duplicatePart(arr: Arrangement, id: string): Edit {
    const i = arr.parts.findIndex((p) => p.id === id);
    if (i < 0) return refused(NO_PART);
    if (arr.parts.length >= ARRANGEMENT_LIMITS.parts.max) return refused(`A piece holds up to ${ARRANGEMENT_LIMITS.parts.max} parts, and this one has them.`);
    const from = arr.parts[i];
    const copy: Part = { ...from, id: freeId(arr.parts), name: freeName(arr.parts, from.name) };
    return checked({ ...arr, parts: [...arr.parts.slice(0, i + 1), copy, ...arr.parts.slice(i + 1)] });
}

/** The piece with a part one lane up (`by` -1) or down (1); as it is where the part is already at that end. */
export function movePart(arr: Arrangement, id: string, by: -1 | 1): Arrangement {
    const i = arr.parts.findIndex((p) => p.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= arr.parts.length) return arr;
    const parts = [...arr.parts];
    [parts[i], parts[j]] = [parts[j], parts[i]];
    return { ...arr, parts };
}

// ---- A part ----

export function renamePart(arr: Arrangement, id: string, name: string): Edit {
    if (!found(arr, id)) return refused(NO_PART);
    const tidy = name.replace(/\s+/g, ' ').trim();
    if (tidy === '') return refused('A part needs a name: it is written on its lane.');
    if (tidy.length > NAME_MOST) return refused(`A part's name can be up to ${NAME_MOST} letters long.`);
    if (arr.parts.some((p) => p.id !== id && p.name.toLowerCase() === tidy.toLowerCase())) return refused(`Another part is called "${tidy}". Each part needs a name of its own.`);
    // A step that changes nothing gives the piece it was given, here and in every step: there is nothing for Undo to take.
    if (tidy === found(arr, id)!.name) return done(arr);
    return checked(withPart(arr, id, (p) => ({ ...p, name: tidy })));
}

/** The beats a part written in bars may come in on, in a piece in its time: the first of each bar. Said as a teacher counts, from 1. */
const barBeats = (time: number): string => `beat 1, ${time + 1}, ${2 * time + 1} and so on`;

/** The piece with a part coming in on beat `at` (0 is the piece's first beat). */
export function setEntry(arr: Arrangement, id: string, at: number): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (!Number.isInteger(at) || at < 0) return refused('A part comes in on a whole beat, from beat 1.');
    if (at > ARRANGEMENT_LIMITS.beats.max) return refused('That is later than any piece lasts.');
    if (part.music.bars && arr.time !== null && at % arr.time !== 0) {
        return refused(`"${part.name}" is written in bars, so it comes in on the first beat of a bar: ${barBeats(arr.time)}.`);
    }
    if (at === part.entry.at) return done(arr);
    return checked(withPart(arr, id, (p) => ({ ...p, entry: { ...p.entry, at } })));
}

/** The piece with what a part does where its music ends before the piece does. A part set to repeat does so until the piece ends, until a number of times is chosen for it (setTimes). */
export function setWhenShorter(arr: Arrangement, id: string, whenShorter: WhenShorter): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (whenShorter === part.entry.whenShorter) return done(arr);
    // A number of times is a repeat's own: it goes with any other choice.
    const next = withPart(arr, id, (p) => ({ ...p, entry: { at: p.entry.at, whenShorter } }));
    // A part that repeats does not say where the piece ends: the others do, or an ending that is said. Where they would
    // end it sooner than it ended before, it keeps its length (settled): so every part may be set to repeat in any order.
    return checked(next, undefined, { before: arr, made: whenShorter === 'ostinato' ? found(next, id) ?? undefined : undefined });
}

/**
 * How many times a part that repeats may be played: until the piece ends (0), or a number of times from twice to eight;
 * and the number it has, where that is another.
 */
export function timesChoices(part: Pick<Part, 'entry'>): Choice<number>[] {
    // ("Until the piece ends" was cut to "Until the piece er" in its list on a phone: half the sheet's width is all it has.)
    const out: Choice<number>[] = [{ value: 0, label: 'Until the end' }, ...[2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: `${n} times` }))];
    const has = part.entry.times;
    if (has !== undefined && !out.some((c) => c.value === has)) out.push({ value: has, label: `${has} times` });
    return out;
}

/** The piece with a part that repeats played `times` times in all, or (null) until the piece ends. */
export function setTimes(arr: Arrangement, id: string, times: number | null): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (part.entry.whenShorter !== 'ostinato') return refused(`"${part.name}" does not repeat. Choose "Repeat" for it first.`);
    const { min, max } = ARRANGEMENT_LIMITS.times;
    if (times !== null && (!Number.isInteger(times) || times < min || times > max)) return refused('A part that repeats is played twice or more, or until the piece ends.');
    if ((times ?? undefined) === part.entry.times) return done(arr);
    const entry = times === null ? { at: part.entry.at, whenShorter: part.entry.whenShorter } : { ...part.entry, times };
    // "Until the piece ends" hands the ending back to the other parts: the length a number of times gave goes with it.
    return checked(withPart(arr, id, (p) => ({ ...p, entry })), undefined, { before: arr });
}

/**
 * Where a part's music lies in the piece, in a sentence: the beats it takes, how many times it is played, and how long
 * that is in all. (How long its own music is, once through, is said with what it is: kindWords.) None of this is in
 * the part's music: it is the piece's.
 */
export function placementWords(arr: Arrangement, part: Part): string {
    const own = ownBeats(part);
    const { from, to } = placementOf(arr, part);
    const span = (a: number, b: number): string => (b - a <= 1 ? `on ${beatSaid(arr, a)}` : `from ${beatSaid(arr, a)} to ${beatSaid(arr, b - 1)}`);
    const passes = passesOf(part);
    if (passes === 1) {
        const stops = Math.min(to, part.entry.at + own);
        const played = `Played once, ${span(from, stops)}`;
        return part.entry.whenShorter === 'silent' && stops < to ? `${played}, then rests to the end.` : `${played}.`;
    }
    const whole = Math.floor((to - from) / own), over = (to - from) % own;
    const played = over === 0 ? timesSaid(whole) : whole === 0 ? `${beats(over)} of it` : `${timesSaid(whole)} and ${beats(over)} more`;
    return `${passes === Infinity ? 'Repeats until the piece ends' : 'Repeats'}: played ${played}, ${span(from, to)} (${beats(to - from)}).`;
}

// ---- How a part is shown ----

/** A way a part may be shown, and what the choice is called. */
export interface ShownChoice {
    readonly shown: Representation;
    readonly label: string;
}

/** Whether two ways of showing a part are the same lane: the same cards, the stave (whatever its colours and names), or one line. */
export const sameLane = (a: Representation, b: Representation): boolean => (a.as === 'cards' ? b.as === 'cards' && a.set === b.set : a.as === b.as);

const CARDS_OFFERED: readonly { readonly set: string; readonly label: string }[] = [
    { set: 'syllables', label: 'Syllables' },
    { set: 'rhythm', label: 'Fruit characters' },
    { set: 'pitch', label: 'Bells' },
    { set: 'handsigns', label: 'Hand signs' },
    { set: 'pitches', label: 'Written note cards' },
    { set: 'notation', label: 'Stave cards' },
];

/** How a part is shown, as it goes on from "shown": "on the stave", "on a line", "as hand signs". */
const shownSaid = (shown: Representation): string => {
    if (shown.as === 'stave') return 'on the stave';
    if (shown.as === 'line') return 'on a line';
    const label = CARDS_OFFERED.find((c) => c.set === shown.set)?.label;
    return label === undefined ? 'as it was' : `as ${label.toLowerCase()}`;
};

/**
 * The ways a part can be shown in this piece, each one that its music has the cards or the notes for: a rhythm on one
 * line, as syllables or as fruit; a tune on the stave, as bells, hand signs or note cards, or as the syllables of its rhythm. The
 * way it is shown now is among them wherever it can be shown at all. A tune's stave keeps the colours and names it has,
 * or is written with its pitches named and no colours where it has not been on the stave before.
 *
 * Written note cards are pitch names and nothing else, and no pitch is named over do re mi (lanesOfPiece): where another
 * part is shown as bells or hand signs they would look as the stave cards do, so they are offered only to a part that is
 * set so already.
 */
export function shownChoices(arr: Arrangement, part: Part): ShownChoice[] {
    const stave: Representation = part.shown.as === 'stave' ? part.shown : { as: 'stave', colours: false, names: true };
    // One rule decides: a way is offered where the part's lane can be drawn that way (a rhythm has no pitches for the
    // stave or the bells; a tune has no fruit, and pitches that a line has no places for).
    const all: ShownChoice[] = [
        { shown: stave, label: 'The stave' },
        { shown: { as: 'line' }, label: 'Notes on a line' },
        ...CARDS_OFFERED.map((c): ShownChoice => ({ shown: { as: 'cards', set: c.set }, label: c.label })),
    ];
    const solfa = arr.parts.some((p) => p.id !== part.id && inSolfa(p));
    const names = (shown: Representation): boolean => shown.as === 'cards' && shown.set === 'pitches';
    return all.filter((c) => laneOf(arr, { ...part, shown: c.shown }).ok && !(solfa && names(c.shown) && !names(part.shown)));
}

/** The piece with a part shown another way; refused, with why, where its music cannot be shown so. */
export function setShown(arr: Arrangement, id: string, shown: Representation): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    const lane = laneOf(arr, { ...part, shown });
    if (lane.ok === false) return refused(lane.why);
    if (JSON.stringify(shown) === JSON.stringify(part.shown)) return done(arr);
    return checked(withPart(arr, id, (p) => ({ ...p, shown })));
}

// ---- How a part is heard ----

/** A choice in a list: what is kept, and what a teacher reads. */
export interface Choice<T extends string | number = string> {
    readonly value: T;
    readonly label: string;
}

/**
 * What a part may be played on: a rhythm on the percussion a class has (a clap, a wood block, claves, a hand drum, a
 * shaker), a tune on a sound that has its pitches (a bell, a xylophone, the soft organ). Neither is offered the
 * other's: a wood block cannot play a tune.
 */
export const voiceChoices = (part: Pick<Part, 'music'>): Choice[] =>
    (part.music.kind === 'rhythm' ? INSTRUMENTS : PITCH_SOUNDS).map((v) => ({ value: v.id, label: v.name }));

/** The piece with a part played on another instrument or sound. Its music is not changed. */
export function setVoice(arr: Arrangement, id: string, voice: string): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (!voiceChoices(part).some((c) => c.value === voice)) {
        return refused(part.music.kind === 'rhythm'
            ? `"${part.name}" is a rhythm: it is played on a clap, a wood block, claves, a hand drum or a shaker.`
            : `"${part.name}" is a tune: it is played on a bell, a xylophone or the soft organ, which have its pitches.`);
    }
    if (voice === part.sound.voice) return done(arr);
    return checked(withPart(arr, id, (p) => ({ ...p, sound: { ...p.sound, voice } })));
}

/** How loud a part is, as a teacher chooses it: three levels, and silent. A silent part's lane is shown as any other's. */
export type Loudness = 'loud' | 'medium' | 'quiet' | 'silent';
export const LOUDNESS: readonly (Choice<Loudness> & { readonly volume: number })[] = [
    { value: 'loud', label: 'Loud', volume: 100 },
    { value: 'medium', label: 'Medium', volume: 60 },
    { value: 'quiet', label: 'Quiet', volume: 30 },
    { value: 'silent', label: 'Silent', volume: 0 },
];

/** Which of those a part is: silent where it is muted or turned right down, and otherwise the level nearest its own. */
export function loudnessOf(part: Pick<Part, 'sound'>): Loudness {
    if (part.sound.muted || part.sound.volume <= 0) return 'silent';
    const heard = LOUDNESS.filter((l) => l.value !== 'silent');
    return heard.reduce((best, l) => (Math.abs(l.volume - part.sound.volume) < Math.abs(best.volume - part.sound.volume) ? l : best)).value;
}

/** The piece with a part as loud as that. Silent, it is muted and keeps the level it had, to come back to. */
export function setLoudness(arr: Arrangement, id: string, loudness: Loudness): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    const level = LOUDNESS.find((l) => l.value === loudness);
    if (!level) return refused('A part is loud, medium, quiet or silent.');
    const sound = level.value === 'silent' ? { ...part.sound, muted: true } : { ...part.sound, muted: false, volume: level.volume };
    if (sound.muted === part.sound.muted && sound.volume === part.sound.volume) return done(arr);
    return checked(withPart(arr, id, (p) => ({ ...p, sound })));
}

// ---- The piece ----

/**
 * The count-ins a teacher may choose: none, a bar or two bars where the piece has bars, four beats or eight where it
 * has none; and the one the piece has, where that is none of those (a board's own count of two, say), so that the list
 * shows what is true.
 */
export function countInChoices(arr: Pick<Arrangement, 'countIn' | 'time'>): Choice<number>[] {
    const bar = arr.time ?? 4;
    const max = ARRANGEMENT_LIMITS.countIn.max;
    const usual: Choice<number>[] = [
        { value: 0, label: 'None' },
        ...[1, 2].filter((n) => n * bar <= max).map((n) => ({ value: n * bar, label: arr.time === null ? beats(n * bar) : `${n} bar${n === 1 ? '' : 's'}` })),
    ];
    if (usual.some((c) => c.value === arr.countIn)) return usual;
    return [...usual, { value: arr.countIn, label: beats(arr.countIn) }].sort((a, b) => a.value - b.value);
}

/** The piece counted in for `countIn` beats before its first, or not at all (0). */
export function setCountIn(arr: Arrangement, countIn: number): Edit {
    const { min, max } = ARRANGEMENT_LIMITS.countIn;
    if (!Number.isInteger(countIn) || countIn < min || countIn > max) return refused(`A count-in is a whole number of beats, up to ${max}, or none.`);
    return countIn === arr.countIn ? done(arr) : checked({ ...arr, countIn });
}

/**
 * Where the piece may end: when its parts have finished (0), where it has a part that ends by itself; and after each
 * bar (or beat, in a piece with no bars) from the earliest it may end to sixteen past where it ends now, so that a
 * later ending is always there to choose. The ending it has is among them.
 */
export function endChoices(arr: Arrangement): Choice<number>[] {
    const unit = arr.time ?? 1;
    const out: Choice<number>[] = [];
    const natural = naturalEnd(arr);
    // With no part that ends by itself, the piece is at least long enough for its last part to come in.
    const least = hasEnder(arr) ? natural : toBarLine(arr, Math.max(...arr.parts.map((p) => p.entry.at)) + 1);
    if (hasEnder(arr)) out.push({ value: 0, label: 'When its parts have finished' });
    const latest = Math.min(ARRANGEMENT_LIMITS.beats.max, Math.max(least, toBarLine(arr, lengthOf(arr))) + 16 * unit);
    for (let length = least + (hasEnder(arr) ? unit : 0); length <= latest; length += unit) {
        out.push({ value: length, label: endSaid(arr, length).replace(/^a/, 'A') });
    }
    const has = arr.ends;
    if (has !== undefined && !out.some((c) => c.value === has)) out.push({ value: has, label: endSaid(arr, has).replace(/^a/, 'A') });
    return out.sort((a, b) => a.value - b.value);
}

/**
 * The piece ending after `ends` beats, or (null) when its parts have finished. It never ends before a part that ends by
 * itself has: nothing is cut off. A piece whose every part repeats until it ends has to say where that is.
 */
export function setEnds(arr: Arrangement, ends: number | null): Edit {
    if (ends === null) {
        if (arr.ends === undefined) return done(arr);
        if (!hasEnder(arr)) return refused('Every part repeats until the piece ends, so the piece has to say where that is.');
        return checked(without(arr, 'ends'));
    }
    if (!Number.isInteger(ends) || ends < 1 || ends > ARRANGEMENT_LIMITS.beats.max) return refused('A piece ends after a whole number of beats.');
    if (arr.time !== null && ends % arr.time !== 0) return refused(`A piece with ${inABar(arr.time)} ends at the end of a bar.`);
    if (ends < naturalEnd(arr)) {
        const late = arr.parts.filter((p) => (endsBy(p) ?? 0) > ends);
        return refused(`${late.map((p) => `"${p.name}"`).join(' and ')} would not have finished by then. The piece can end ${endSaid(arr, naturalEnd(arr))} or later: nothing is cut off.`);
    }
    return ends === arr.ends ? done(arr) : checked({ ...arr, ends });
}

/**
 * What a tune's tonic is called on the page: its key, as on the pages it is made on. (For bells and hand signs it is where
 * do is put; do is the first note of the key, whichever is chosen, so it is never said to be on a pitch.) Null for a
 * rhythm and for written pitches, which have none.
 */
export function tonicLabel(part: Pick<Part, 'music'>): string | null {
    return part.music.kind !== 'pitch' || part.music.tonal === 'written' ? null : 'Key';
}

const pitchClass = (midi: number): number => ((midi % 12) + 12) % 12;

/**
 * The one pitch do is put on for a name: the app's own do of that name where it has one (KEY_RANGE: the B flat below
 * middle C to the F above it, which is every do a board can be made with), and for the four names it has none of (F
 * sharp to A) the pitch just above them. So in the key of G it is the G above middle C, where a tune written in G has its own do.
 */
export const doOn = (pitch: number): number => KEY_RANGE.low + ((pitchClass(pitch) - pitchClass(KEY_RANGE.low) + 12) % 12);

/**
 * Where a tune's tonic may be put in this piece: where it was made, and where each other tune of the piece has its
 * own, wherever the part can still be shown as it is from there (a stave has only so many lines). Nothing is offered
 * for a rhythm, which has no pitch, or for written pitches, which have no do. The tonic it has is among them.
 *
 * Each is a pitch, as a MIDI note number. For a tune with a do it is the one pitch the app has for that name (doOn):
 * the key of G is one sound, however the lane is drawn and wherever the tune was made, and it is not offered where the
 * lane cannot show the tune from there. A tune in a key is written on the stave, whose keys are filed under their own
 * numbers (STAVE_KEYS): for it, the nearest pitch of that name to where it was made from which it can be shown.
 */
export function tonicChoices(arr: Arrangement, part: Part): Choice<number>[] {
    if (part.music.kind !== 'pitch' || part.music.tonal === 'written') return [];
    const own = part.music.definition.tonic;
    const major = part.music.tonal === 'key' ? ' major' : '';
    const out: Choice<number>[] = [{ value: own, label: `${keyName(own)}${major}, as it was made` }];
    const seen = new Set([pitchClass(own)]);
    const { min, max } = PITCH_LIMITS.tonic;
    for (const other of arr.parts) {
        const theirs = other.id === part.id ? null : tonicOf(other);
        if (theirs === null || seen.has(pitchClass(theirs))) continue;
        seen.add(pitchClass(theirs));
        const named: number[] = [];
        if (part.music.tonal === 'do') named.push(doOn(theirs));
        else {
            for (let v = min; v <= max; v++) if (pitchClass(v) === pitchClass(theirs)) named.push(v);
            named.sort((a, b) => Math.abs(a - own) - Math.abs(b - own) || b - a);
        }
        const fits = named.find((v) => laneOf(arr, { ...part, tonic: v }).ok);
        if (fits !== undefined) out.push({ value: fits, label: `${keyName(fits)}${major}, as "${other.name}" has` });
    }
    const now = tonicOf(part)!;
    if (!out.some((c) => c.value === now)) out.push({ value: now, label: `${keyName(now)}${major}` });
    return out;
}

/**
 * The piece with a tune's tonic put on `tonic` (a MIDI note number), or (null) back where its own music has it. The
 * tune's music is not changed: the same notes of the same scale, from another tonic, for this piece. Refused for a
 * rhythm, for written pitches, and where the part could no longer be shown as it is.
 */
export function setTonic(arr: Arrangement, id: string, tonic: number | null): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (part.music.kind !== 'pitch') return refused(`"${part.name}" is a rhythm: it has no pitch to move.`);
    if (part.music.tonal === 'written') return refused(`"${part.name}" is written pitches, which have no key to change. To change its notes, change its board where it was made and add it again.`);
    const own = part.music.definition.tonic;
    const to = tonic === null || tonic === own ? undefined : tonic;
    if (to === part.tonic) return done(arr);
    const { min, max } = PITCH_LIMITS.tonic;
    if (to !== undefined && (!Number.isInteger(to) || to < min || to > max)) return refused('That is higher or lower than a tune can be put here.');
    const moved: Part = to === undefined ? without(part, 'tonic') : { ...part, tonic: to };
    if (to !== undefined && laneOf(arr, part).ok) {
        const lane = laneOf(arr, moved);
        if (lane.ok === false) return refused(`"${part.name}" cannot be shown as it is in ${keyName(to)}. ${lane.why}`);
    }
    return checked(withPart(arr, id, () => moved));
}

/** The key a tune is in, in this piece, in a few words: "in C" of bells, "in G major" of a tune on the stave, and the one it was made in if a teacher has moved it. Nothing for a rhythm; written pitches say that they are. */
export function tonalSaid(part: Part): string | null {
    if (part.music.kind !== 'pitch') return null;
    if (part.music.tonal === 'written') return 'written pitches, with no key';
    const now = tonicOf(part)!;
    const own = part.music.definition.tonic;
    const major = part.music.tonal === 'key' ? ' major' : '';
    const say = (tonic: number): string => `in ${keyName(tonic)}${major}`;
    return now === own ? say(now) : `${say(now)} here (made ${say(own)})`;
}

/** A tune's tonic put where another tune of the piece has its own: what a teacher may try, in one press. */
export interface TonalProposal {
    readonly part: string;
    readonly tonic: number;
    /** What the press is called: `Try "Bells" in G`. */
    readonly label: string;
}

/**
 * Where the tunes of a piece are not in one key, what may be tried about it: each tune that is somewhere else, put
 * where most of the others are (and, where as many are in several places, the place met first), wherever it can still
 * be shown as it is from there. Where no tune can be put there (a stave has only so many lines), the next place is
 * tried. A proposal is only ever that: nothing is moved until a teacher presses it, every one can be put back, and a
 * piece whose tunes are in different keys is played as it is. None where the tunes agree.
 */
export function tonalProposals(arr: Arrangement): TonalProposal[] {
    const keyed = arr.parts.filter((p) => tonicOf(p) !== null);
    const classes = keyed.map((p) => pitchClass(tonicOf(p)!));
    const count = (c: number): number => classes.filter((x) => x === c).length;
    // The places the tunes are: the one most of them are at first, and of places with as many, the one met first.
    const places = [...new Set(classes)].sort((a, b) => count(b) - count(a));
    for (const to of places) {
        const out: TonalProposal[] = [];
        for (const part of keyed) {
            if (pitchClass(tonicOf(part)!) === to) continue;
            const choice = tonicChoices(arr, part).find((c) => pitchClass(c.value) === to);
            if (!choice) continue;
            const major = part.music.kind === 'pitch' && part.music.tonal === 'key' ? ' major' : '';
            out.push({ part: part.id, tonic: choice.value, label: `Try "${part.name}" in ${keyName(choice.value)}${major}` });
        }
        if (out.length > 0) return out;
    }
    return [];
}

/** Whether the page a part was made on can give it the key of `tonic`, which it has not there: the key of that name, whichever octave the page has it in. */
function pageCanGive(part: Part, tonic: number): boolean {
    if (part.music.kind !== 'pitch' || part.music.tonal === 'written' || !boardOf(part).ok || pitchClass(part.music.definition.tonic) === pitchClass(tonic)) return false;
    return part.music.tonal === 'key' ? staveKeyFor(tonic) !== undefined : KEYS.some((k) => pitchClass(k) === pitchClass(tonic));
}

/**
 * The parts to open where they were made, for the tunes of a piece to be in one key: the other way, beside trying another
 * key here (`offers`, as tonalProposals gives them). Each part that a key is offered to, where its own page has that key;
 * or, where none of their pages has it, the one tune that is in it already, where its page has the key that they are all
 * in. None where no page could settle it: opened, it would have nothing for the teacher to do about it.
 */
export function partsToAdapt(arr: Arrangement, offers: readonly TonalProposal[]): string[] {
    const offered = offers.map((o) => ({ part: found(arr, o.part)!, tonic: o.tonic }));
    const theirs = offered.filter((o) => pageCanGive(o.part, o.tonic)).map((o) => o.part.id);
    if (theirs.length > 0 || offered.length === 0) return theirs;
    const { part, tonic } = offered[0], now = tonicOf(part)!;
    const there = arr.parts.filter((p) => tonicOf(p) !== null && pitchClass(tonicOf(p)!) === pitchClass(tonic));
    const oneKey = arr.parts.every((p) => tonicOf(p) === null || there.includes(p) || pitchClass(tonicOf(p)!) === pitchClass(now));
    return oneKey && there.length === 1 && pageCanGive(there[0], now) ? [there[0].id] : [];
}

/** The piece with the steady beat heard under its parts, or not. The count-in is heard either way. */
export function setBeat(arr: Arrangement, beat: boolean): Edit {
    return beat === arr.beat ? done(arr) : checked({ ...arr, beat });
}

export function setTitle(arr: Arrangement, title: string): Edit {
    const tidy = title.replace(/\s+/g, ' ').trim();
    if (tidy === '') return refused('The piece needs a name.');
    if (tidy.length > TITLE_MOST) return refused(`The piece's name can be up to ${TITLE_MOST} letters long.`);
    return tidy === arr.title ? done(arr) : checked({ ...arr, title: tidy });
}

/** The piece at `tempo` beats a minute: every part is played at it, and none of their own music is changed. */
export function setTempo(arr: Arrangement, tempo: number): Edit {
    const { min, max } = ARRANGEMENT_LIMITS.tempo;
    if (!Number.isInteger(tempo) || tempo < min || tempo > max) return refused(`The tempo is a whole number of beats a minute, from ${min} to ${max}.`);
    return tempo === arr.tempo ? done(arr) : checked({ ...arr, tempo });
}

/** The part that fixes the piece's time: the first that is written in bars, or null where none is and a teacher may choose. */
export const timeFixedBy = (arr: Arrangement): Part | null => arr.parts.find((p) => p.music.bars) ?? null;

/** The piece in `time` beats in a bar, or with no bars (null). Its parts are not changed: a board of cards has no bars of its own to keep. */
export function setTime(arr: Arrangement, time: number | null): Edit {
    if (time === arr.time) return done(arr);
    const fixed = timeFixedBy(arr);
    if (fixed) return refused(`"${fixed.name}" is written in ${inABar(arr.time!)}, so the piece is too. A piece of boards of cards alone can be given any time, or none.`);
    if (!TIMES.includes(time)) return refused('A piece has 2, 3 or 4 beats in a bar, or no bars.');
    return checked({ ...arr, time });
}

// ---- What to say of a part ----

const KIND_WORDS: Readonly<Record<string, string>> = {
    stave: 'Tune on the stave', rhythm: 'Fruit characters', syllables: 'Syllables', pitch: 'Bells', handsigns: 'Hand signs', pitches: 'Written note cards', notation: 'Stave cards',
};

/** What a part is, in a few words: what it was made as, and how long its own music is. */
export function kindWords(part: Part): string {
    // A part that was not brought from anywhere (the model allows one) is said by its music alone. So is a rhythm on a
    // line: what stands in its lane is neither a syllable nor a fruit, whichever cards it was made of.
    const made = part.shown.as === 'line' ? undefined : part.from?.set;
    const kind = made !== undefined && Object.hasOwn(KIND_WORDS, made) ? KIND_WORDS[made] : part.music.kind === 'rhythm' ? 'Rhythm' : 'Tune';
    return `${kind}, ${beats(ownBeats(part))}`;
}

/** The file a part was brought from, in a sentence; nothing where that is not known. */
export const fromWords = (part: Part): string => (part.from?.file ? `From the file "${part.from.file}".` : '');
