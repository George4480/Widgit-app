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
//   - A part is named by the name of the file it was brought from, where a teacher gave it one of its own, and
//     otherwise by what it is ("Syllables", "Bells", "Tune"); a name already taken is given a number.
//
// Pure: no page, no file. The page reads a file and gives its board's music here.

import {
    ARRANGEMENT_LIMITS, ARRANGEMENT_VERSION, lengthOf, ownBeats, validateArrangement,
    type Arrangement, type Part, type Representation, type WhenShorter,
} from '../music/arrangement';
import type { BoardResource } from '../project/resources';
import { PartError, laneOf, partOf } from './arrangement';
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

/**
 * An arrangement as the model takes it, or why not. What the steps here refuse in their own words never reaches this;
 * what does is said as the model says it (a piece too long to play, most often).
 */
function checked(arr: Arrangement, note?: string): Edit {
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
        return refused(`"${part.name}" repeats and comes in on beat ${part.entry.at + 1}, and the piece would then end after beat ${end}: "${part.name}" would never be heard. Bring "${part.name}" in earlier, or let it play once, first.`);
    }
    return refused(`That cannot be done: ${problems[0].path} ${problems[0].message}`);
}

const withPart = (arr: Arrangement, id: string, change: (part: Part) => Part): Arrangement => ({ ...arr, parts: arr.parts.map((p) => (p.id === id ? change(p) : p)) });
const found = (arr: Arrangement, id: string): Part | undefined => arr.parts.find((p) => p.id === id);
const NO_PART = 'That part is not in the piece any more.';

// ---- Bringing a board in ----

/** What a part is called from what it is, where its file gives it no name of its own. */
const KIND_NAMES: Readonly<Record<string, string>> = {
    rhythm: 'Fruit', syllables: 'Syllables', pitch: 'Bells', handsigns: 'Hand signs', notation: 'Stave cards', pitches: 'Note cards',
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

/**
 * What a part brought from a board is called.
 *
 * Its file's name, where that is a name of its own: as the board's own title has it, where the file is named after the
 * title (Save keeps a title's letters and digits and nothing else of it), and as the file has it where a teacher has
 * named the file something else. With no such file, the board's title, where that is a name of its own. A board still
 * under the title Create gives every board of its kind ("My Syllable board") has no name of its own, whatever its file
 * is called after it: it is called what it is.
 */
export function nameFor(resource: BoardResource, file?: string): string {
    const kind = resource.stave ? 'Tune' : (Object.hasOwn(KIND_NAMES, resource.set) ? KIND_NAMES[resource.set] : 'Part');
    const own = (name: string): boolean => plain(name) !== '' && !USUAL_TITLES.has(plain(name));
    const title = String(resource.definition.title ?? '').replace(/\s+/g, ' ').trim();
    const base = file === undefined ? '' : fileBase(file);
    if (own(base)) return (plain(base) === plain(title) ? title : base).slice(0, NAME_MOST).trim();
    if (own(title) && (file === undefined || plain(base) === '')) return title.slice(0, NAME_MOST).trim();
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
            version: ARRANGEMENT_VERSION, id: bringing.pieceId ?? 'my-piece', title: PIECE_TITLE,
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
 * The piece without a part; null when it was the last, for a piece has at least one. Its time stays what it was, and
 * is the teacher's to choose once no part written in bars is left to fix it. One thing else can change, and is told:
 * where every part left repeats, the first of them plays once from now on, since a piece of ostinatos alone has no end.
 */
export function removePart(arr: Arrangement, id: string): Edit | null {
    const parts = arr.parts.filter((p) => p.id !== id);
    if (parts.length === 0) return null;
    if (parts.every((p) => p.entry.whenShorter === 'ostinato')) {
        // The part taken out was the one that said where the piece ends: the first of those left says so now.
        const first = parts[0];
        return checked({ ...arr, parts: parts.map((p, i) => (i === 0 ? { ...p, entry: { ...p.entry, whenShorter: 'once' } } : p)) },
            `"${first.name}" now plays once: a piece needs a part that does not repeat, to say where it ends.`);
    }
    return checked({ ...arr, parts });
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

/** The piece with what a part does where its music ends before the piece does. */
export function setWhenShorter(arr: Arrangement, id: string, whenShorter: WhenShorter): Edit {
    const part = found(arr, id);
    if (!part) return refused(NO_PART);
    if (whenShorter === part.entry.whenShorter) return done(arr);
    if (whenShorter === 'ostinato' && arr.parts.every((p) => p.id === id || p.entry.whenShorter === 'ostinato')) {
        return refused(arr.parts.length === 1
            ? 'A piece needs a part that does not repeat, to say where it ends, and this is its only part.'
            : 'A piece needs a part that does not repeat, to say where it ends. Every other part repeats already.');
    }
    const next = withPart(arr, id, (p) => ({ ...p, entry: { ...p.entry, whenShorter } }));
    // A part that repeats does not say where the piece ends: the others do. One that comes in after they have all
    // ended would never be heard, which is said in the piece's own beats before the model has to refuse it.
    if (whenShorter === 'ostinato') {
        const end = lengthOf(next);
        if (part.entry.at >= end) {
            return refused(`"${part.name}" comes in on beat ${part.entry.at + 1}. If it repeated, the piece would end after beat ${end}, where the parts that do not repeat end, and "${part.name}" would never be heard. Bring it in earlier, or leave it to play once.`);
        }
    }
    return checked(next);
}

// ---- How a part is shown ----

/** A way a part may be shown, and what the choice is called. */
export interface ShownChoice {
    readonly shown: Representation;
    readonly label: string;
}

/** Whether two ways of showing a part are the same lane: the same cards, or the stave (whatever its colours and names). */
export const sameLane = (a: Representation, b: Representation): boolean => (a.as === 'stave' ? b.as === 'stave' : b.as === 'cards' && a.set === b.set);

const CARDS_OFFERED: readonly { readonly set: string; readonly label: string }[] = [
    { set: 'syllables', label: 'Syllables' },
    { set: 'rhythm', label: 'Fruit characters' },
    { set: 'pitch', label: 'Bells' },
    { set: 'handsigns', label: 'Hand signs' },
    { set: 'pitches', label: 'Written note cards' },
    { set: 'notation', label: 'Stave cards' },
];

/**
 * The ways a part can be shown in this piece, each one that its music has the cards or the notes for: a rhythm as
 * syllables or fruit; a tune on the stave, as bells, hand signs or note cards, or as the syllables of its rhythm. The
 * way it is shown now is among them wherever it can be shown at all. A tune's stave keeps the colours and names it has,
 * or is written with its pitches named and no colours where it has not been on the stave before.
 */
export function shownChoices(arr: Arrangement, part: Part): ShownChoice[] {
    const stave: Representation = part.shown.as === 'stave' ? part.shown : { as: 'stave', colours: false, names: true };
    // One rule decides: a way is offered where the part's lane can be drawn that way (a rhythm has no pitches for the
    // stave or the bells; a tune has no fruit).
    const all: ShownChoice[] = [
        { shown: stave, label: 'The stave' },
        ...CARDS_OFFERED.map((c): ShownChoice => ({ shown: { as: 'cards', set: c.set }, label: c.label })),
    ];
    return all.filter((c) => laneOf(arr, { ...part, shown: c.shown }).ok);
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

// ---- The piece ----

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
    // A part that was not brought from anywhere (the model allows one) is said by its music alone.
    const made = part.from?.set;
    const kind = made !== undefined && Object.hasOwn(KIND_WORDS, made) ? KIND_WORDS[made] : part.music.kind === 'rhythm' ? 'Rhythm' : 'Tune';
    return `${kind}, ${beats(ownBeats(part))}`;
}

/** The file a part was brought from, in a sentence; nothing where that is not known. */
export const fromWords = (part: Part): string => (part.from?.file ? `From the file "${part.from.file}".` : '');
