// The round loop's and the canon's marks, and how each one follows the tile it was set on when the song's list of
// tiles changes.
//
// A mark is a place in the song's list of tiles (0-based), or -1 for none. The list changes when the order is edited
// (a step removed, added or moved), and it is built again from the order at Finish and when a saved file writes the
// order out. A mark goes with its tile, to the tile's new place. When its tile has gone, or the change leaves it in an
// order it cannot have, the mark is cleared and the caller is told, so the app can say so. A mark is never moved onto
// another tile.
//
// The canon's marks, as the app stores them (styleConfig):
//  - entries[i]: the tile the leader is on when voice i + 2 comes in, -1 for no entry. Never the first tile, where the
//    leader starts, and in singing order: each voice comes in after the voice before it.
//  - starts[i], ends[i]: the stretch voice i + 2 sings. A start of 0 means "from the first tile" and an end of -1 "to
//    the end", so 0 and -1 are the whole line, whatever the first and last tiles are.
//  - loopStart, loopEnd: the ending loop, -1 for none.
// The round loop is { start, end }, -1 for an end not set.
//
// Pure data in, pure data out: nothing here touches the page.

/** Where each place of the list before a change is after it; undefined for a place whose tile has gone. */
export type PlaceMap = (old: number) => number | undefined;

/** After a removal. `kept` lists, in order, the place before the removal of each entry that is left. */
export function placesAfterRemoval(kept: readonly number[]): PlaceMap {
    const now = new Map(kept.map((old, i) => [old, i]));
    return (old) => now.get(old);
}

/** After the entry at `from` is taken out and put back in at `to`: the list keeps its length. */
export function placesAfterMove(from: number, to: number): PlaceMap {
    return (old) => {
        if (old === from) return to;
        let now = old;
        if (from < now) now--;
        if (to <= now) now++;
        return now;
    };
}

/** After `count` new entries are put in at place `at`: everything from `at` on moves along. */
export function placesAfterInsert(at: number, count: number): PlaceMap {
    return (old) => (old >= at ? old + count : old);
}

/** What tells one entry of the list from another: the step of a drawn order it was made from, and its tile. */
export interface EntryKeys {
    occurrence?: string;
    tile?: string;
}

/**
 * After the list is built again. Each entry before is found in the new list by the step it was made from; one that
 * names no step, or whose new list names none (no order drawn, before or after), is found by its tile instead. Each
 * new entry is found once, and a tile's entries are taken in order.
 */
export function placesByIdentity(before: readonly EntryKeys[], after: readonly EntryKeys[]): PlaceMap {
    const now = new Map<number, number>();
    const taken = new Set<number>();
    const stepsAfter = after.some((e) => e.occurrence);
    const byStep = new Map<string, number>();
    const byTile = new Map<string, number[]>();
    after.forEach((e, i) => {
        if (e.occurrence && !byStep.has(e.occurrence)) byStep.set(e.occurrence, i);
        if (e.tile) byTile.set(e.tile, [...(byTile.get(e.tile) ?? []), i]);
    });
    const byItsStep = (e: EntryKeys) => !!e.occurrence && stepsAfter;
    before.forEach((e, old) => {
        if (!byItsStep(e)) return;
        const i = byStep.get(e.occurrence!);
        if (i !== undefined && !taken.has(i)) {
            now.set(old, i);
            taken.add(i);
        }
    });
    before.forEach((e, old) => {
        if (byItsStep(e) || !e.tile) return;
        const queue = byTile.get(e.tile) ?? [];
        while (queue.length && taken.has(queue[0])) queue.shift();
        const i = queue.shift();
        if (i === undefined) return;
        now.set(old, i);
        taken.add(i);
    });
    return (old) => now.get(old);
}

/** Why a mark was cleared: its tile has gone, the change put it out of order, or (an entry) its tile is now the first. */
export type ClearedWhy = 'removed' | 'order' | 'first';

export type ClearedMark =
    | { mark: 'round'; why: ClearedWhy }
    | { mark: 'entry'; voice: number; why: ClearedWhy }
    | { mark: 'phrase'; voice: number; why: ClearedWhy }
    | { mark: 'loop'; why: ClearedWhy };

export interface RoundLoop {
    start: number;
    end: number;
}

/**
 * The round loop after the list changes: each end goes with its tile. A loop whose first or last tile has gone, or whose
 * end no longer comes after its start, is cleared.
 */
export function followRound(round: RoundLoop, place: PlaceMap): { round: RoundLoop; cleared: ClearedMark[] } {
    if (round.start === -1 && round.end === -1) return { round: { start: -1, end: -1 }, cleared: [] };
    const start = round.start === -1 ? -1 : place(round.start);
    const end = round.end === -1 ? -1 : place(round.end);
    if (start === undefined || end === undefined) return { round: { start: -1, end: -1 }, cleared: [{ mark: 'round', why: 'removed' }] };
    if (end !== -1 && end <= start) return { round: { start: -1, end: -1 }, cleared: [{ mark: 'round', why: 'order' }] };
    return { round: { start, end }, cleared: [] };
}

export interface CanonMarks {
    entries: number[];
    starts: number[];
    ends: number[];
    loopStart: number;
    loopEnd: number;
}

/**
 * The canon's marks after the list changes. `length` is the list's length before the change: a mark at or past it is
 * on no tile (a default the canon has not used yet) and is left as it is. `moved` is the place, before the change, of
 * the entry a move took elsewhere, when the change is a move.
 *
 * - An entry goes with its tile. It is cleared when its tile has gone, when the change makes its tile the first (where the
 *   leader starts), and when the change puts it out of singing order: the entry the move took is the one cleared, or
 *   else the later voice's.
 * - A phrase's first and last tiles go with their tiles ("from the first tile" and "to the end" stay as they are). The
 *   phrase is cleared to the whole line when either has gone, or its last tile now comes before its first.
 * - The ending loop goes with its tiles, and is cleared when either has gone or its last tile now comes before its first.
 */
export function followCanon(marks: CanonMarks, place: PlaceMap, length: number, moved?: number): { marks: CanonMarks; cleared: ClearedMark[] } {
    const cleared: ClearedMark[] = [];
    const onTile = (p: number) => p >= 0 && p < length;
    const follow = (p: number): number | undefined => (onTile(p) ? place(p) : p);

    const entries = marks.entries.map((p, i) => {
        if (!onTile(p)) return p;
        const now = place(p);
        if (now === undefined) {
            cleared.push({ mark: 'entry', voice: i + 2, why: 'removed' });
            return -1;
        }
        if (now === 0 && p !== 0) {
            cleared.push({ mark: 'entry', voice: i + 2, why: 'first' });
            return -1;
        }
        return now;
    });
    // Singing order, among the entries that are on a tile. Only an order the change made is put right: two entries that
    // were out of order before it are left to the app, which keeps its own rules for them.
    const inOrder: number[] = [];
    const crossed = (later: number, earlier: number) => entries[later] <= entries[earlier] && marks.entries[earlier] < marks.entries[later];
    for (let i = 0; i < entries.length; i++) {
        if (entries[i] < 0 || !onTile(marks.entries[i])) continue;
        let keep = true;
        while (inOrder.length && crossed(i, inOrder[inOrder.length - 1])) {
            const before = inOrder[inOrder.length - 1];
            if (moved === undefined || marks.entries[before] !== moved) {
                keep = false;
                break;
            }
            inOrder.pop();
            entries[before] = -1;
            cleared.push({ mark: 'entry', voice: before + 2, why: 'order' });
        }
        if (keep) {
            inOrder.push(i);
        } else {
            entries[i] = -1;
            cleared.push({ mark: 'entry', voice: i + 2, why: 'order' });
        }
    }
    // Report the entries in voice order, whichever was found first.
    const entryCleared = cleared.splice(0).sort((a, b) => (a as { voice: number }).voice - (b as { voice: number }).voice);
    cleared.push(...entryCleared);

    const starts = [...marks.starts];
    const ends = [...marks.ends];
    for (let i = 0; i < Math.max(starts.length, ends.length); i++) {
        const s = starts[i] ?? 0;
        const e = ends[i] ?? -1;
        const start = s > 0 ? follow(s) : s;
        const end = e >= 0 ? follow(e) : e;
        if (start === undefined || end === undefined || (end >= 0 && end < start)) {
            if (i < starts.length) starts[i] = 0;
            if (i < ends.length) ends[i] = -1;
            cleared.push({ mark: 'phrase', voice: i + 2, why: start === undefined || end === undefined ? 'removed' : 'order' });
            continue;
        }
        if (i < starts.length) starts[i] = start;
        if (i < ends.length) ends[i] = end;
    }

    let loopStart = marks.loopStart;
    let loopEnd = marks.loopEnd;
    if (loopStart >= 0 || loopEnd >= 0) {
        const ls = loopStart >= 0 ? follow(loopStart) : loopStart;
        const le = loopEnd >= 0 ? follow(loopEnd) : loopEnd;
        if (ls === undefined || le === undefined || (ls >= 0 && le >= 0 && le < ls)) {
            cleared.push({ mark: 'loop', why: ls === undefined || le === undefined ? 'removed' : 'order' });
            loopStart = -1;
            loopEnd = -1;
        } else {
            loopStart = ls;
            loopEnd = le;
        }
    }
    return { marks: { entries, starts, ends, loopStart, loopEnd }, cleared };
}

/** What the canon is doing, for what a note about cleared marks mentions. */
export interface MarksNoteContext {
    /** The canon is switched on. Its marks are mentioned only then. */
    canonOn: boolean;
    /** How many voices the canon has, the leader included: voices 2 to `voices` are in use. */
    voices: number;
    /** Each voice has its own phrase. Phrases are mentioned only then. */
    phrasesOn: boolean;
    /**
     * Whether Undo puts back what was cleared, as it does after an edit (the default). A video made again begins its own
     * history, so after one it does not, and the note does not say so.
     */
    undo?: boolean;
}

const WHY: Record<ClearedWhy, string> = {
    removed: 'its first or last tile was removed',
    order: 'its last tile now comes before its first',
    first: 'its tile is now the first',
};

/**
 * What the app says when an edit clears marks: one sentence for each mark in use, then which voices are left out of
 * the canon, then (unless `undo` is false) that Undo puts them back. '' when nothing in use was cleared. The round loop is always mentioned; the
 * canon's marks only while the canon is on, and only for voices in use (phrases only while each voice has its own).
 */
export function clearedMarksNote(cleared: readonly ClearedMark[], ctx: MarksNoteContext): string {
    const said: string[] = [];
    const leftOut: number[] = [];
    const seen = new Set<string>();
    for (const c of cleared) {
        const key = JSON.stringify(c);
        if (seen.has(key)) continue;
        seen.add(key);
        if (c.mark === 'round') {
            said.push(`The round loop was cleared: ${WHY[c.why]}.`);
        } else if (!ctx.canonOn) {
            continue;
        } else if (c.mark === 'entry') {
            if (c.voice > ctx.voices) continue;
            const why = c.why === 'removed' ? 'its tile was removed'
                : c.why === 'first' ? 'its tile is now the first, where the leader starts'
                    : 'its tile is now out of singing order';
            said.push(`Voice ${c.voice}'s entry was cleared: ${why}.`);
            if (!leftOut.includes(c.voice)) leftOut.push(c.voice);
        } else if (c.mark === 'phrase') {
            if (c.voice > ctx.voices || !ctx.phrasesOn) continue;
            said.push(`Voice ${c.voice}'s phrase was cleared, so it sings the whole line: ${WHY[c.why]}.`);
        } else {
            said.push(`The canon's ending loop was cleared: ${WHY[c.why]}.`);
        }
    }
    if (!said.length) return '';
    leftOut.sort((a, b) => a - b);
    if (leftOut.length === 1) {
        said.push(`Voice ${leftOut[0]} is left out of the canon until you pick its entry again.`);
    } else if (leftOut.length > 1) {
        const names = `${leftOut.slice(0, -1).join(', ')} and ${leftOut[leftOut.length - 1]}`;
        said.push(`Voices ${names} are left out of the canon until you pick their entries again.`);
    }
    if (ctx.undo !== false) said.push('Undo puts back what was cleared.');
    return said.join(' ');
}

// ---- A file's canon, checked against its song as it opens ----
//
// The Result view used to move a mark it could not place: an entry past the song's last tile onto the last tile, one on
// the first tile onto the second (KD76). That started a voice where the teacher never put it, with nothing said. A file
// is now checked as it opens: each mark in use that is on no tile of the song is cleared, never moved, and said. Marks
// not in use (the canon off, voices beyond its voices, phrases while each voice does not have its own) are its defaults,
// which may be past the end of a short song, and are left as they are, as followCanon leaves them.

/** What a file's canon is doing, as it opens. */
export interface CanonInUse {
    /** The canon is switched on. */
    on: boolean;
    /** Its voices, the leader included: voices 2 to `voices` have marks in use. */
    voices: number;
    /** Each voice sings its own phrase. */
    phrasesOn: boolean;
}

/** Why a mark a file holds was cleared as it opened: past the song's last tile, out of order, on the first tile, or not a tile number. */
export type OffSongWhy = 'past' | 'order' | 'first' | 'unreadable';

export type MarkOffSong =
    | { mark: 'entry'; voice: number; at: unknown; why: OffSongWhy }
    | { mark: 'phrase'; voice: number; why: OffSongWhy }
    | { mark: 'loop'; why: OffSongWhy };

const isPlace = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * The marks of a file's canon that are in use, checked against its song of `length` tiles. An entry is cleared (to -1,
 * no entry: the voice is left out) when it is past the last tile, on the first tile where the leader starts, or not a
 * tile number; a phrase is cleared to the whole line, and the ending loop to none, when either end is past the last tile
 * or not a tile number, or the end comes before the start. Below 0 means what the app reads it as: no entry, a phrase
 * from the first tile or to the end, no loop or a loop to the end. Entries on tiles but out of singing order are left to
 * the app's own rules, as they are after an edit.
 */
export function canonOnSong(marks: CanonMarks, use: CanonInUse, length: number): { marks: CanonMarks; cleared: MarkOffSong[] } {
    const out: CanonMarks = { entries: [...marks.entries], starts: [...marks.starts], ends: [...marks.ends], loopStart: marks.loopStart, loopEnd: marks.loopEnd };
    const cleared: MarkOffSong[] = [];
    if (!use.on) return { marks: out, cleared };
    const last = Math.min(Math.max(Math.floor(use.voices) || 2, 2), 4) - 1;   // entries[0 .. last - 1] are in use
    for (let i = 0; i < last && i < out.entries.length; i++) {
        const p: unknown = out.entries[i];
        if (typeof p === 'number' && p < 0) continue;
        const why: OffSongWhy | null = !isPlace(p) ? 'unreadable' : p === 0 ? 'first' : p >= length ? 'past' : null;
        if (why) {
            cleared.push({ mark: 'entry', voice: i + 2, at: p, why });
            out.entries[i] = -1;
        }
    }
    if (use.phrasesOn) {
        for (let i = 0; i < last; i++) {
            if (i >= out.starts.length && i >= out.ends.length) continue;
            const s: unknown = out.starts[i] ?? 0;
            const e: unknown = out.ends[i] ?? -1;
            let why: OffSongWhy | null = null;
            if (!isPlace(s) || !isPlace(e)) why = 'unreadable';
            else if (s >= length || e >= length) why = 'past';
            else if (e >= 0 && e < Math.max(s, 0)) why = 'order';
            if (why) {
                cleared.push({ mark: 'phrase', voice: i + 2, why });
                if (i < out.starts.length) out.starts[i] = 0;
                if (i < out.ends.length) out.ends[i] = -1;
            }
        }
    }
    const ls: unknown = out.loopStart;
    const le: unknown = out.loopEnd;
    if (!(typeof ls === 'number' && ls < 0) && ls !== undefined && ls !== null) {
        const end: unknown = le ?? -1;
        let why: OffSongWhy | null = null;
        if (!isPlace(ls) || !isPlace(end)) why = 'unreadable';
        else if (ls >= length || end >= length) why = 'past';
        else if (end >= 0 && end < ls) why = 'order';
        if (why) {
            cleared.push({ mark: 'loop', why });
            out.loopStart = -1;
            out.loopEnd = -1;
        }
    }
    return { marks: out, cleared };
}

/** What a load says about a mark it cleared: one sentence, with what follows from it. */
export function offSongNote(c: MarkOffSong, length: number): string {
    // Places in the song are cues, counted from 1, as the rest of the report says them.
    const cues = length === 0 ? 'no cues' : `${length} cue${length === 1 ? '' : 's'}`;
    if (c.mark === 'entry') {
        const what = c.why === 'past' ? `was on cue ${(c.at as number) + 1}, but the song has ${cues}`
            : c.why === 'first' ? 'was on the first cue, where the leader starts'
                : 'could not be read';
        return `Voice ${c.voice}'s entry ${what}, so it was cleared. Voice ${c.voice} is left out of the canon until you pick its entry again.`;
    }
    const why = c.why === 'past' ? (length > 0 ? `reached past the song's last cue (cue ${length})` : 'was set, but the song has no cues')
        : c.why === 'order' ? 'ended before it began'
            : 'could not be read';
    return c.mark === 'phrase'
        ? `Voice ${c.voice}'s phrase ${why}, so it was cleared, and Voice ${c.voice} sings the whole line.`
        : `The canon's ending loop ${why}, so it was cleared.`;
}
