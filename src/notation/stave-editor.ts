// Writing a tune on the stave (Notation → Create): what each key, button and click does to the tune and to the blue
// box, the box the next note goes in, and what a person using a screen reader hears it did. Each change to the tune is
// a step Undo takes back, with the blue box put back where it was before the change (on the box clicked, for a click).
//
// A pitch key writes its note in the blue box, held for the beats the teacher chose, and the blue box moves on past it;
// Rest writes a rest there (a rest fills one box). ◀ ▶ move the blue box, so a note is changed by writing over it. A
// change that would make the tune longer than a board's music can be (MAX_EVENTS notes and rests, every rest the stave
// draws counting, or MAX_TUNE_BEATS beats to the end of its last bar, so it plays at any tempo) is refused, and said.
//
// Pure: src/workspace/stave-maker.ts draws the board and passes on what was pressed.

import {
    HIGHEST_STEP, LOWEST_STEP, MAX_BEATS_A_NOTE, MAX_BOXES, MAX_EVENTS, MAX_TUNE_BEATS, NEW_TUNE, NOTE_NAMES,
    barEndOf, erase, eventsOf, fits, headKindOf, keyOfTune, layoutOf, lengthOf, noteAt, pagesOf, shift, spokenPitchOf, staveKeyOf, write,
    type BeatsPerBar, type StaveKey, type StaveTune, type TuneNote,
} from './stave-board';

/** The board as it is: the tune, the blue box (0 to MAX_BOXES) and how many beats a new note is held (1 to 4). */
export interface EditorState {
    readonly tune: StaveTune;
    readonly cursor: number;
    readonly hold: number;
}

/** What can be asked of the board. */
export type EditorAction =
    /** A pitch key, or a pitch typed: the note on that line or space, in the blue box. */
    | { readonly type: 'pitch'; readonly step: number }
    /** A click on a line or space of a box: the note there. */
    | { readonly type: 'place'; readonly index: number; readonly step: number }
    /** Rest: a rest in the blue box. */
    | { readonly type: 'rest' }
    /** ◀ ▶: the blue box a box back (-1) or on (+1). */
    | { readonly type: 'move'; readonly by: number }
    /** A tap on a box, and Home and End: the blue box to that box. */
    | { readonly type: 'go'; readonly index: number }
    /** Previous page (-1) and Next page (+1). */
    | { readonly type: 'page'; readonly by: number }
    /** ↑ ↓: the note in the blue box, or the one just before an empty blue box, a line or space up (+1) or down (-1). */
    | { readonly type: 'shift'; readonly by: number }
    /** Delete: take out the note (or rest) in the blue box. */
    | { readonly type: 'clear' }
    /** Backspace: take out the note before the blue box, and the blue box back to where that note began. */
    | { readonly type: 'back' }
    | { readonly type: 'time'; readonly time: BeatsPerBar }
    | { readonly type: 'key'; readonly tonic: number }
    | { readonly type: 'colours'; readonly on: boolean }
    | { readonly type: 'names'; readonly on: boolean }
    /** A note's length, chosen before its pitch: how many beats the next notes are held. Not a change to the tune. */
    | { readonly type: 'hold'; readonly beats: number };

/** A change to the tune, as Undo and Redo take it: the tune before and after, where the blue box goes back to, and where it went. */
export interface EditStep {
    readonly before: StaveTune;
    readonly after: StaveTune;
    readonly at: number;
    readonly next: number;
    /** What was said when it was made. */
    readonly what: string;
}

export interface Editor {
    readonly state: EditorState;
    readonly past: readonly EditStep[];
    readonly future: readonly EditStep[];
}

/** The most changes Undo keeps; the oldest goes first. */
export const UNDO_LIMIT = 200;

const clampBox = (index: number): number => Math.max(0, Math.min(MAX_BOXES, Math.trunc(index)));
const clampHold = (beats: number): number => Math.max(1, Math.min(MAX_BEATS_A_NOTE, Math.trunc(beats) || 1));
const isStep = (step: number): boolean => Number.isInteger(step) && step >= LOWEST_STEP && step <= HIGHEST_STEP;

/** A board to write on: the tune (a new one if none), the blue box after its last note, and a new note held `hold` beats. */
export function newEditor(tune: StaveTune = NEW_TUNE, hold = 1): Editor {
    return { state: { tune, cursor: clampBox(lengthOf(tune)), hold: clampHold(hold) }, past: [], future: [] };
}

export const canUndo = (editor: Editor): boolean => editor.past.length > 0;
export const canRedo = (editor: Editor): boolean => editor.future.length > 0;

/** Where box `index` is, as it is said: "bar 2, beat 3". Bars are counted on through the lines and pages. */
export const whereOf = (index: number, time: BeatsPerBar): string => `bar ${Math.floor(index / time) + 1}, beat ${(index % time) + 1}`;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A line or space's pitch as it is said, "high" for the C above middle C: "F sharp", "high C". */
export const spokenNoteOf = (step: number, key: StaveKey): string => (step === HIGHEST_STEP ? `high ${spokenPitchOf(step, key)}` : spokenPitchOf(step, key));

const beatsText = (beats: number): string => `${beats} ${beats === 1 ? 'beat' : 'beats'}`;

/** What a box holds, as it is said after it is moved to: "Bar 1, beat 2: D." */
export function describeBox(tune: StaveTune, index: number): string {
    const key = keyOfTune(tune);
    const n = noteAt(tune, index);
    let what: string;
    // A box with nothing written in it is a rest in a bar the tune reaches (as the board draws it), and empty after it.
    if (!n) what = index < barEndOf(tune) ? 'a rest' : 'empty';
    else if (n.step === null) what = 'a rest';
    else if (n.at === index) what = n.beats > 1 ? `${spokenNoteOf(n.step, key)}, held ${beatsText(n.beats)}` : spokenNoteOf(n.step, key);
    else what = `${spokenNoteOf(n.step, key)}, held on`;
    return `${capital(whereOf(index, tune.time))}: ${what}.`;
}

/** Why a change is refused that would make the tune longer than a board's music can be: too many notes and rests, or too many beats. */
const tooLong = (next: StaveTune): string => {
    const events = eventsOf(next).length;
    if (events > MAX_EVENTS) return `A tune can have up to ${MAX_EVENTS} notes and rests (every rest on the stave counts, the ones that fill its last bar too), and this would make ${events}. Take some out, or make a second board.`;
    return `A tune can last up to ${MAX_TUNE_BEATS} beats, so it plays at any tempo, and this would make ${barEndOf(next)}. Take some out, or make a second board.`;
};

/** What a key's signature is, as it is said: "Key of G: F sharp." */
function keyText(key: StaveKey): string {
    if (key.signs.length === 0) return `Key of ${key.spoken}: no sharps or flats.`;
    return `Key of ${key.spoken}: ${key.signs.map((s) => spokenPitchOf(s.step, key)).join(' and ')}.`;
}

/** What a note or rest is, as it is said when it is taken out: "C", "the rest". */
const noteText = (n: TuneNote, key: StaveKey): string => (n.step === null ? 'the rest' : spokenNoteOf(n.step, key));

interface Applied {
    readonly state: EditorState;
    /** Where Undo puts the blue box back to, where the tune changed; null where it did not. */
    readonly at: number | null;
    readonly say: string;
}

const same = (state: EditorState, say = ''): Applied => ({ state, at: null, say });

function writeNote(state: EditorState, at: number, step: number, undoAt: number): Applied {
    if (!isStep(step)) return same(state);
    const { tune, hold } = state;
    const next = write(tune, at, step, hold);
    if (!fits(next)) return same(state, tooLong(next));
    const held = hold > 1 ? `, held ${beatsText(hold)},` : '';
    return { state: { ...state, tune: next, cursor: clampBox(at + hold) }, at: undoAt, say: `${capital(spokenNoteOf(step, keyOfTune(tune)))}${held} in ${whereOf(at, tune.time)}.` };
}

/** The tune without the note `n`, the blue box at `cursor` after it; refused where the boxes it leaves would make the tune too long. */
function takeOut(state: EditorState, n: TuneNote, cursor: number): Applied {
    const next = erase(state.tune, n.at);
    if (!fits(next)) return same(state, tooLong(next));
    return { state: { ...state, tune: next, cursor }, at: state.cursor, say: `${capital(noteText(n, keyOfTune(state.tune)))} in ${whereOf(n.at, state.tune.time)} taken out.` };
}

/** What `action` does to the board. */
export function apply(state: EditorState, action: EditorAction): Applied {
    const { tune, cursor } = state;
    const key = keyOfTune(tune);
    switch (action.type) {
        case 'pitch':
            return writeNote(state, cursor, action.step, cursor);
        case 'place': {
            const at = clampBox(action.index);
            return writeNote(state, at, action.step, at);
        }
        case 'rest': {
            const next = write(tune, cursor, null, 1);
            if (!fits(next)) return same(state, tooLong(next));
            return { state: { ...state, tune: next, cursor: clampBox(cursor + 1) }, at: cursor, say: `Rest in ${whereOf(cursor, tune.time)}.` };
        }
        case 'move': {
            const to = clampBox(cursor + Math.sign(action.by));
            if (to === cursor) return same(state, to === 0 ? 'The blue box is on the first beat.' : 'The blue box is as far on as a tune can go.');
            return same({ ...state, cursor: to }, describeBox(tune, to));
        }
        case 'go': {
            const to = clampBox(action.index);
            return same({ ...state, cursor: to }, describeBox(tune, to));
        }
        case 'page': {
            const layout = layoutOf(tune.time, key);
            const page = Math.floor(cursor / layout.perPage);
            // Next page exists only where the tune goes on to it, so the blue box lands on the tune, never past its end.
            const to = action.by > 0
                ? (page + 1 < pagesOf(tune, layout, cursor) ? Math.min(cursor + layout.perPage, lengthOf(tune)) : cursor)
                : (page > 0 ? cursor - layout.perPage : cursor);
            if (to === cursor) return same(state, action.by > 0 ? 'This is the last page.' : 'This is the first page.');
            const pages = pagesOf(tune, layout, to);
            return same({ ...state, cursor: to }, `Page ${Math.floor(to / layout.perPage) + 1} of ${pages}. ${describeBox(tune, to)}`);
        }
        case 'shift': {
            const n = noteAt(tune, cursor) ?? tune.notes.find((m) => m.at + m.beats === cursor);
            if (!n) return same(state, 'There is no note in the blue box to move.');
            if (n.step === null) return same(state, 'A rest has no pitch to move.');
            const next = shift(tune, n.at, Math.sign(action.by));
            if (next === tune) {
                return same(state, action.by > 0
                    ? `${capital(spokenNoteOf(HIGHEST_STEP, key))} is the highest note on the board.`
                    : `${capital(spokenNoteOf(LOWEST_STEP, key))} is the lowest note on the board.`);
            }
            const to = noteAt(next, n.at)!.step!;
            return { state: { ...state, tune: next }, at: cursor, say: `${capital(spokenNoteOf(n.step, key))} moved ${action.by > 0 ? 'up' : 'down'} to ${spokenNoteOf(to, key)} in ${whereOf(n.at, tune.time)}.` };
        }
        case 'clear': {
            const n = noteAt(tune, cursor);
            if (!n) return same(state, `${capital(whereOf(cursor, tune.time))} is ${cursor < barEndOf(tune) ? 'a rest' : 'empty'} already.`);
            return takeOut(state, n, cursor);
        }
        case 'back': {
            if (cursor === 0) return same(state, 'The blue box is on the first beat.');
            const n = noteAt(tune, cursor - 1);
            if (!n) return same({ ...state, cursor: cursor - 1 }, describeBox(tune, cursor - 1));
            return takeOut(state, n, n.at);
        }
        case 'time': {
            if (action.time === tune.time) return same(state);
            return { state: { ...state, tune: { ...tune, time: action.time } }, at: cursor, say: `Time: ${action.time} beats a bar.` };
        }
        case 'key': {
            const k = staveKeyOf(action.tonic);
            if (!k || k.tonic === tune.tonic) return same(state);
            return { state: { ...state, tune: { ...tune, tonic: k.tonic } }, at: cursor, say: keyText(k) };
        }
        case 'colours': {
            if (action.on === tune.colours) return same(state);
            return { state: { ...state, tune: { ...tune, colours: action.on } }, at: cursor, say: action.on ? "Bell colours on: each note in its scale point's colour." : 'Bell colours off.' };
        }
        case 'names': {
            if (action.on === tune.names) return same(state);
            return { state: { ...state, tune: { ...tune, names: action.on } }, at: cursor, say: action.on ? 'The pitches are shown under the notes.' : 'The pitches are hidden.' };
        }
        case 'hold': {
            const beats = clampHold(action.beats);
            if (beats === state.hold) return same(state);
            return same({ ...state, hold: beats }, `${capital(NOTE_NAMES[headKindOf(beats)])}: each new note lasts ${beatsText(beats)}.`);
        }
    }
}

/** Ask the board for `action`: the board after it, with the change kept for Undo, and what to say. */
export function act(editor: Editor, action: EditorAction): { editor: Editor; say: string } {
    const r = apply(editor.state, action);
    if (r.at === null) return { editor: { ...editor, state: r.state }, say: r.say };
    const step: EditStep = { before: editor.state.tune, after: r.state.tune, at: r.at, next: r.state.cursor, what: r.say };
    return { editor: { state: r.state, past: [...editor.past, step].slice(-UNDO_LIMIT), future: [] }, say: r.say };
}

/** Take back the last change: the tune as it was, and the blue box where it was before it. */
export function undo(editor: Editor): { editor: Editor; say: string } {
    const step = editor.past[editor.past.length - 1];
    if (!step) return { editor, say: 'There is nothing to undo.' };
    return {
        editor: { state: { ...editor.state, tune: step.before, cursor: step.at }, past: editor.past.slice(0, -1), future: [...editor.future, step] },
        say: `Undone: ${step.what}`,
    };
}

/** Make the last change taken back again. */
export function redo(editor: Editor): { editor: Editor; say: string } {
    const step = editor.future[editor.future.length - 1];
    if (!step) return { editor, say: 'There is nothing to redo.' };
    return {
        editor: { state: { ...editor.state, tune: step.after, cursor: step.next }, past: [...editor.past, step], future: editor.future.slice(0, -1) },
        say: `Redone: ${step.what}`,
    };
}

/** The pitch a key typed writes: C to B on their lines and spaces from middle C, and Shift+C the C above. Undefined for any other key. */
export function stepOfKey(key: string, shiftKey: boolean): number | undefined {
    const i = 'cdefgab'.indexOf(key.toLowerCase());
    if (key.length !== 1 || i < 0) return undefined;
    if (shiftKey) return i === 0 ? HIGHEST_STEP : undefined;
    return LOWEST_STEP + i;
}
