// Changing an arrangement one step at a time (src/teach/arrangement-edit.ts), as the Ensemble page does: bringing a
// saved board in as a part, taking a part out, copying it, moving its lane, naming it, saying when it comes in and what
// it does when its music ends, how it is shown, and the piece's name, tempo and time.
//
// Each step gives a new arrangement the model takes (validateArrangement), or says why not and changes nothing. No step
// changes the music a part was brought in with: "Waiting, finishing and resting must not modify the source phrase"
// (the owner, 28 December 2026). The boards are made as Create makes them (test/e2e/support/boards.ts).
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_LIMITS, lengthOf, placementOf, validateArrangement, type Arrangement, type Part } from '../../src/music/arrangement';
import type { BoardResource } from '../../src/project/resources';
import { laneOf, partOf, soundOf } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import {
    NAME_MOST, PIECE_TITLE, TIMES, TITLE_MOST, WHEN_WORDS, addPart, duplicatePart, freeId, freeName, fromWords, kindWords, movePart, nameFor, removePart, renamePart,
    sameLane, setEntry, setShown, setTempo, setTime, setTitle, setWhenShorter, shownChoices, timeFixedBy, type Edit,
} from '../../src/teach/arrangement-edit';
import { RELEASE_TUNE, cardBoard, savedName, staveBoard, tuneOfSteps } from '../e2e/support/boards';

// ---- Boards, as a teacher has them saved ----

/** Syllables: ta, ta-di, ta-a. Four beats, at 72, on a drum. */
const DRUM = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', tempo: 72, instrument: 'drum', countIn: 2 }).music;
/** Fruit: beet, cherry, a Shh, avocado. Four beats. */
const FRUIT = cardBoard('fruit.json', 'rhythm', [['beet'], ['cherry'], ['shh'], ['avocado']], { title: 'My Rhythm board' }).music;
/** Bells: do and sol, two beats each, in the key of C. */
const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' }).music;
const HANDS = cardBoard('hands.json', 'handsigns', [['hand-do', 1], ['hand-mi', 1], ['hand-do-high', 2]], { title: 'My Hand sign board' }).music;
/** Written note cards: C, E, G. */
const NOTES = cardBoard('notes.json', 'pitches', [['pitch-c4', 1], ['pitch-e4', 1], ['pitch-g4', 2]], { title: 'My Pitch card board' }).music;
/** The release fixture, written on the stave: two bars of 4/4 in G. */
const TUNE = staveBoard('My Notation board.json', RELEASE_TUNE).music;
/** A bar of 4/4 in C on the stave: C, D, E, high C. */
const SCALE = staveBoard('scale.json', tuneOfSteps([[-2, 1], [-1, 1], [0, 1], [5, 1]])).music;
/** A bar of 3/4 in C on the stave. */
const WALTZ = staveBoard('waltz.json', tuneOfSteps([[-2, 1], [0, 1], [2, 1]], { time: 3 })).music;

const done = (edit: Edit | null): Arrangement => {
    if (edit === null) throw new Error('the piece has no parts left');
    if (edit.ok === false) throw new Error(edit.why);
    return edit.arr;
};
const whyNot = (edit: Edit | null): string => {
    if (edit === null || edit.ok !== false) throw new Error('the step was done');
    return edit.why;
};
/** A piece of these boards, each brought in from a file of its own name. */
const pieceOf = (...boards: readonly (readonly [BoardResource, string])[]): Arrangement => boards.reduce<Arrangement | null>((arr, [board, file]) => done(addPart(arr, board, { file })), null)!;
const part = (arr: Arrangement, id: string): Part => arr.parts.find((p) => p.id === id)!;

/** Frozen all the way down: a step that changed what it was given would throw. */
function frozen<T>(value: T): T {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const v of Object.values(value)) frozen(v);
    }
    return value;
}

const BAND = frozen(pieceOf([DRUM, 'drum.json'], [TUNE, 'My Notation board.json'], [BELLS, 'bells.json'], [FRUIT, 'fruit.json']));

describe('bringing a board in', () => {
    it('the first board starts the piece: its tempo, count-in and beat are the piece\'s, and it has no bars of its own', () => {
        const arr = done(addPart(null, DRUM, { file: 'drum.json', on: '2026-12-28T10:00:00.000Z', pieceId: 'piece-abc' }));
        expect(arr).toMatchObject({ id: 'piece-abc', title: PIECE_TITLE, tempo: 72, countIn: 2, time: null, beat: true });
        expect(arr.parts).toHaveLength(1);
        expect(arr.parts[0]).toMatchObject({
            id: 'part-1', name: 'drum', entry: { at: 0, whenShorter: 'once' }, shown: { as: 'line' },
            sound: { voice: 'drum', volume: 100, muted: false, solo: false },
            from: { set: 'syllables', file: 'drum.json', on: '2026-12-28T10:00:00.000Z' },
        });
        expect(validateArrangement(arr)).toEqual([]);
        // With nothing said of the piece or the file, it is still a piece.
        const plain = done(addPart(null, DRUM));
        expect(plain.id).toBe('my-piece');
        expect(plain.parts[0].name).toBe('Rhythm');
        expect(plain.parts[0].from).not.toHaveProperty('file');
        expect(plain.parts[0].from).not.toHaveProperty('on');
    });

    it('a piece begun with a tune written in bars has the tune\'s time', () => {
        expect(done(addPart(null, TUNE)).time).toBe(4);
        expect(done(addPart(null, WALTZ)).time).toBe(3);
        expect(done(addPart(null, BELLS)).time).toBe(null);
    });

    it('a part is a copy of the board\'s music, whole: the board is not touched, and a change to the part is no change to it', () => {
        const before = JSON.stringify(DRUM);
        const arr = done(addPart(null, frozen(structuredClone(DRUM))));
        expect(arr.parts[0].music.definition).toEqual(DRUM.definition);
        expect(arr.parts[0].music.definition).not.toBe(DRUM.definition);
        expect(JSON.stringify(DRUM)).toBe(before);
    });

    it('each board after the first is the last lane, comes in on the first beat and plays once; the piece\'s tempo stays the first board\'s', () => {
        expect(BAND.parts.map((p) => [p.id, p.name])).toEqual([['part-1', 'drum'], ['part-2', 'Tune'], ['part-3', 'bells'], ['part-4', 'fruit']]);
        expect(BAND.parts.every((p) => p.entry.at === 0 && p.entry.whenShorter === 'once')).toBe(true);
        expect(BAND.tempo).toBe(72);
        expect(BAND.countIn).toBe(2);
        // Each part keeps its own music's tempo as it was written: the piece plays it at the piece's.
        expect(part(BAND, 'part-2').music.definition.tempo).toBe(80);
        expect(validateArrangement(BAND)).toEqual([]);
    });

    it('a tune written in bars gives its time to a piece that had none, and says so; boards of cards join in any time', () => {
        const cards = pieceOf([DRUM, 'drum.json'], [BELLS, 'bells.json']);
        expect(cards.time).toBe(null);
        const edit = addPart(cards, TUNE, { file: 'My Notation board.json' });
        expect(edit).toMatchObject({ ok: true, note: 'The piece is now in 4 beats in a bar, as "Tune" is written.' });
        expect(done(edit).time).toBe(4);
        // A second tune in the same time, and more cards, join with nothing to say.
        const more = addPart(done(edit), SCALE, { file: 'scale.json' });
        expect(more.ok && more.note).toBe(undefined);
        const fruit = addPart(done(more), FRUIT, { file: 'fruit.json' });
        expect(fruit.ok && fruit.note).toBe(undefined);
        expect(done(fruit).time).toBe(4);
    });

    it('a tune in another time than a tune already in the piece is refused, in both tunes\' names, and nothing is changed', () => {
        const arr = frozen(pieceOf([TUNE, 'My Notation board.json'], [DRUM, 'drum.json']));
        expect(whyNot(addPart(arr, WALTZ, { file: 'waltz.json' }))).toBe(
            'This tune is written in 3 beats in a bar, and "Tune" in 4 beats in a bar. The parts of a piece share its time, so the two cannot be in one piece. Neither has been changed.',
        );
        expect(arr.parts).toHaveLength(2);
        expect(arr.time).toBe(4);
    });

    it('a time a teacher chose for a piece of cards gives way to a tune\'s own, and the piece says so', () => {
        const chosen = done(setTime(pieceOf([DRUM, 'drum.json']), 3));
        const edit = addPart(chosen, TUNE, { file: 'My Notation board.json' });
        expect(edit).toMatchObject({ ok: true, note: 'The piece is now in 4 beats in a bar, as "Tune" is written.' });
        expect(done(edit).time).toBe(4);
    });

    it('a piece holds so many parts and no more', () => {
        let arr = pieceOf([DRUM, 'drum.json']);
        for (let n = 1; n < ARRANGEMENT_LIMITS.parts.max; n++) arr = done(addPart(arr, BELLS, { file: 'bells.json' }));
        expect(arr.parts).toHaveLength(ARRANGEMENT_LIMITS.parts.max);
        expect(whyNot(addPart(arr, BELLS))).toBe(`A piece holds up to ${ARRANGEMENT_LIMITS.parts.max} parts, and this one has them.`);
        expect(whyNot(duplicatePart(arr, 'part-1'))).toBe(`A piece holds up to ${ARRANGEMENT_LIMITS.parts.max} parts, and this one has them.`);
        // Every one has an id and a name of its own.
        expect(new Set(arr.parts.map((p) => p.id)).size).toBe(arr.parts.length);
        expect(new Set(arr.parts.map((p) => p.name.toLowerCase())).size).toBe(arr.parts.length);
    });

    it('a board whose music a piece cannot hold is refused in words, not thrown', () => {
        const odd: BoardResource = { ...DRUM, definition: { ...DRUM.definition, events: [{ id: 'card-1', beats: 5, onsets: [[0, 1]] }] } } as BoardResource;
        expect(whyNot(addPart(null, odd))).toMatch(/^This board cannot be a part of a piece as it is: /);
        const unknown: BoardResource = { ...BELLS, set: 'kazoos' };
        expect(whyNot(addPart(BAND, unknown))).toBe('This tune was made from cards this version does not know ("kazoos"), so what its notes are cannot be said.');
    });
});

describe('what a part is called', () => {
    /** Each kind of board: one under the title Create gives every board of its kind, that title, and what it is called here. */
    const KINDS: readonly (readonly [BoardResource, string, string])[] = [
        [DRUM, 'My Syllable board', 'Rhythm'], [FRUIT, 'My Rhythm board', 'Fruit'], [BELLS, 'My Pitch board', 'Bells'], [HANDS, 'My Hand sign board', 'Hand signs'],
        [NOTES, 'My Pitch card board', 'Note cards'], [TUNE, 'My Notation board', 'Tune'],
    ];
    /** The name Save gives a board's file, before its ending (the browser test of a board saved in Create checks it is the app's). */
    const savedAs = (title: string): string => savedName(title, 'save-all').replace(/\.seesong$/, '');
    /** A board of syllables under a title a teacher gave it. */
    const titled = (title: string): BoardResource => cardBoard('x.json', 'syllables', [['ta']], { title }).music;

    it('the files the app itself saves: the title with "_project.json" or ".seesong" after it, and an underscore wherever the title has anything but a letter, a digit or a hyphen', () => {
        expect(savedAs('My Syllable board')).toBe('My_Syllable_board');
        // A board still under its kind's usual title is called what it is, whichever way it was saved, and a second copy too.
        for (const [board, title, kind] of KINDS) {
            for (const ending of ['_project.json', '.seesong', '_project (2).json', ' (3).seesong', '_project(1).json']) {
                expect(nameFor(board, `${savedAs(title)}${ending}`), `${kind} from ${savedAs(title)}${ending}`).toBe(kind);
            }
        }
        // A board a teacher named is called by that name as it was typed: the file's name has lost its spaces and its marks.
        expect(nameFor(titled('Year 3 claves'), 'Year_3_claves_project.json')).toBe('Year 3 claves');
        expect(nameFor(titled('Year 3 claves'), 'Year_3_claves.seesong')).toBe('Year 3 claves');
        expect(nameFor(titled('Year 3 claves'), 'Year_3_claves_project (2).json')).toBe('Year 3 claves');
        expect(savedAs('Class 4\'s samba!')).toBe('Class_4_s_samba');
        expect(nameFor(titled('Class 4\'s samba!'), 'Class_4_s_samba_project.json')).toBe('Class 4\'s samba!');
        // A file a teacher has named something else is called that, without what Save put into it.
        expect(nameFor(titled('Year 3 claves'), 'Samba_drums_project.json')).toBe('Samba drums');
        expect(nameFor(DRUM, 'Year_3_claves_project.json')).toBe('Year 3 claves');
        // No kind's usual title is a name of a board's own, on whichever kind of board it is found.
        expect(nameFor(DRUM, 'My_Pitch_board_project.json')).toBe('Rhythm');
        expect(nameFor(DRUM, '_project.json')).toBe('Rhythm');
    });

    it('the file of a project with no title yet, which Save can only call "see-song", says nothing: the part is called by its board\'s title or by what it is', () => {
        const FILES = ['see-song_project.json', 'see-song.seesong', 'see-song_project (2).json', 'see-song (1).seesong'];
        for (const file of FILES) {
            for (const [board, , kind] of KINDS) expect(nameFor(board, file), `${kind} from ${file}`).toBe(kind);
            expect(nameFor(titled('Year 3 claves'), file)).toBe('Year 3 claves');
        }
        // A board a teacher has called that is called that.
        expect(nameFor(titled('See Song'), `${savedAs('See Song')}_project.json`)).toBe('See Song');
        expect(nameFor(DRUM, 'See Song at home.json')).toBe('See Song at home');
    });

    it('with no file to go by, the board\'s own title, where it is a name of its own', () => {
        expect(nameFor(titled('Year 3 claves'))).toBe('Year 3 claves');
        expect(nameFor(titled('  Year 3   claves '))).toBe('Year 3 claves');
        expect(nameFor(titled('  My  Syllable board '))).toBe('Rhythm');
        expect(nameFor(titled('x'.repeat(NAME_MOST + 20)))).toBe('x'.repeat(NAME_MOST));
        // A file with a name of its own is what a teacher called this copy: it is used before the title.
        expect(nameFor(titled('Year 3 claves'), 'Group B.json')).toBe('Group B');
        // A file whose name says nothing leaves the title to say it.
        expect(nameFor(titled('Year 3 claves'), '.json')).toBe('Year 3 claves');
    });

    it('a name that is too long is cut between two letters, and never through one: a picture of a note is two units long', () => {
        const note = '\u{1F3B5}', long = `A${note.repeat(40)}`, cut = `A${note.repeat(29)}`;
        expect(nameFor(titled(long))).toBe(cut);
        expect(nameFor(DRUM, `${long}.json`)).toBe(cut);
        expect(partOf(titled(long), { id: 'p' }).name).toBe(cut);
        // And where a number has to follow it, the letters make way for that.
        expect(freeName([{ name: cut }], cut)).toBe(`A${note.repeat(28)} 2`);
        expect(freeName([{ name: note.repeat(30) }], note.repeat(30))).toBe(`${note.repeat(29)} 2`);
    });

    it('the name its file was given, where that is a name of its own', () => {
        expect(nameFor(DRUM, 'drum.json')).toBe('drum');
        expect(nameFor(DRUM, '  Year 3   claves .json')).toBe('Year 3 claves');
        expect(nameFor(DRUM, 'Claves.SeeSong')).toBe('Claves');
        expect(nameFor(DRUM, 'claves.backup.json')).toBe('claves.backup');
        expect(nameFor(TUNE, 'Hot cross buns.json')).toBe('Hot cross buns');
    });

    it('what it is, where its file has only the name every board of its kind is saved under, or none', () => {
        for (const [board, title, kind] of KINDS) {
            expect(nameFor(board), kind).toBe(kind);
            for (const file of [`${title}.json`, `${title} (2).json`, `${title.toLowerCase().replace(/ /g, '-')}.seesong`, `${title.toUpperCase()}.json`, '.json', '   .json']) {
                expect(nameFor(board, file), `${kind} from ${file}`).toBe(kind);
            }
        }
        // Stave cards laid on a board are not a tune written on the stave.
        expect(nameFor(cardBoard('x.json', 'notation', [['staff-c4', 1]], { title: 'My Notation board' }).music)).toBe('Stave cards');
        expect(nameFor({ ...BELLS, set: 'kazoos' })).toBe('Part');
        expect(nameFor({ ...BELLS, set: 'toString' })).toBe('Part');
    });

    it('a name is cut to the longest a part\'s name may be', () => {
        const long = `${'A very long name for a board '.repeat(4)}.json`;
        const name = nameFor(DRUM, long);
        expect(name.length).toBeLessThanOrEqual(NAME_MOST);
        expect(name).toBe('A very long name for a board '.repeat(4).slice(0, NAME_MOST).trim());
    });

    it('the longest names here are the longest the model takes', () => {
        const named = (name: string): Arrangement => ({ ...BAND, parts: BAND.parts.map((p, i) => (i === 0 ? { ...p, name } : p)) });
        expect(validateArrangement(named('x'.repeat(NAME_MOST)))).toEqual([]);
        expect(validateArrangement(named('x'.repeat(NAME_MOST + 1)))).not.toEqual([]);
        expect(validateArrangement({ ...BAND, title: 'x'.repeat(TITLE_MOST) })).toEqual([]);
        expect(validateArrangement({ ...BAND, title: 'x'.repeat(TITLE_MOST + 1) })).not.toEqual([]);
    });

    it('a name already taken is given the first number from 2 that is free, whatever its capitals', () => {
        const named = (...names: string[]) => names.map((name) => ({ name }));
        expect(freeName([], 'Drum')).toBe('Drum');
        expect(freeName(named('Drum'), 'drum')).toBe('drum 2');
        expect(freeName(named('Drum', 'DRUM 2', 'Drum 4'), 'Drum')).toBe('Drum 3');
        // A number this gave is counted on from: beside "Drum", a copy of "Drum 2" is "Drum 3", not "Drum 2 2".
        expect(freeName(named('Drum', 'Drum 2'), 'Drum 2')).toBe('Drum 3');
        expect(freeName(named('Drum', 'Drum 2', 'Drum 3'), 'drum 2')).toBe('drum 4');
        // A number that is the teacher's own is left as it is: the name before it is no part's. A second "Group 1" is
        // not "Group 2", and a copy of "Year 3" is not "Year 4".
        expect(freeName(named('Group 1', 'Group 2'), 'Group 1')).toBe('Group 1 2');
        expect(freeName(named('Year 3'), 'Year 3')).toBe('Year 3 2');
        expect(freeName(named('Year 3', 'Year 3 2'), 'Year 3 2')).toBe('Year 3 3');
        expect(freeName(named('Drum 1', 'Drum'), 'Drum 1')).toBe('Drum 1 2');
        expect(duplicatePart(done(duplicatePart(BAND, 'part-1')), 'part-5')).toMatchObject({ ok: true, arr: { parts: expect.arrayContaining([expect.objectContaining({ name: 'drum 3' })]) } });
        const full = 'x'.repeat(NAME_MOST);
        const next = freeName(named(full), full);
        expect(next).toBe(`${'x'.repeat(NAME_MOST - 2)} 2`);
        expect(next.length).toBe(NAME_MOST);
        // The same board twice is two parts: a round is one board against itself.
        expect(pieceOf([BELLS, 'bells.json'], [BELLS, 'bells.json'], [BELLS, 'bells.json']).parts.map((p) => p.name)).toEqual(['bells', 'bells 2', 'bells 3']);
    });

    it('a new part\'s id is one more than the largest in use, so no two parts of a piece share one', () => {
        const ids = (...all: string[]) => all.map((id) => ({ id }));
        expect(freeId([])).toBe('part-1');
        expect(freeId(ids('part-1', 'part-2'))).toBe('part-3');
        expect(freeId(ids('part-7', 'part-2'))).toBe('part-8');
        expect(freeId(ids('lead', 'part-x', 'part-03'))).toBe('part-4');
        const without = done(removePart(BAND, 'part-2'));
        expect(done(addPart(without, SCALE)).parts.map((p) => p.id)).toEqual(['part-1', 'part-3', 'part-4', 'part-5']);
    });
});

describe('taking a part out, copying it, and moving its lane', () => {
    it('taking one out changes nothing else: the others, their order and the piece\'s time stay', () => {
        const without = done(removePart(BAND, 'part-2'));
        expect(without.parts.map((p) => p.id)).toEqual(['part-1', 'part-3', 'part-4']);
        for (const p of without.parts) expect(p).toBe(part(BAND, p.id));
        // The tune gave the piece its time. With the tune gone the time stays, and is now the teacher's to choose.
        expect(without.time).toBe(4);
        expect(timeFixedBy(BAND)).toBe(part(BAND, 'part-2'));
        expect(timeFixedBy(without)).toBe(null);
        expect(done(setTime(without, null)).time).toBe(null);
        expect(removePart(BAND, 'no-such-part')).toMatchObject({ ok: true, arr: { parts: BAND.parts } });
        // A part that repeats goes on repeating while another part still says where the piece ends, and nothing is said.
        const example = demoArrangement();
        for (const id of ['part-3', 'part-4']) {
            const edit = removePart(example, id);
            expect(edit).toEqual({ ok: true, arr: { ...example, parts: example.parts.filter((p) => p.id !== id) } });
            expect(done(edit).parts[0].entry.whenShorter).toBe('ostinato');
        }
    });

    it('the last part cannot be taken out as a step: there is no piece without one', () => {
        expect(removePart(pieceOf([DRUM, 'drum.json']), 'part-1')).toBe(null);
    });

    it('taking out the last part that ends by itself leaves the piece as long as it was, and says so: no part that is left is changed', () => {
        const repeating = done(setWhenShorter(done(setWhenShorter(BAND, 'part-1', 'ostinato')), 'part-3', 'ostinato'));
        // The fruit goes first: the tune still says where the piece ends, so nothing else changes and nothing is said.
        const three = removePart(repeating, 'part-4');
        expect(three).toEqual({ ok: true, arr: { ...repeating, parts: repeating.parts.filter((p) => p.id !== 'part-4') } });
        // The tune goes: the drum and the bells both repeat until the piece ends, so the piece says where that is.
        const edit = removePart(done(three), 'part-2');
        expect(edit).toMatchObject({ ok: true, note: 'Every part repeats now, so the piece still ends after bar 2. You can change that in the piece\'s Settings, under "Ends".' });
        const two = done(edit);
        expect(two.parts).toEqual(repeating.parts.filter((p) => p.id === 'part-1' || p.id === 'part-3'));
        expect([two.ends, lengthOf(two), lengthOf(repeating)]).toEqual([8, 8, 8]);
        expect(validateArrangement(two)).toEqual([]);
    });

    it('taking out the part a repeating part came in after leaves the piece as long as it was, and says so', () => {
        // The drum repeats and comes in on beat 5, while the tune is still playing: with the tune gone the bells and the
        // fruit end after beat 4, before the drum comes in. Nothing is refused and nothing of the drum is changed.
        const late = done(setEntry(done(setWhenShorter(BAND, 'part-1', 'ostinato')), 'part-1', 4));
        const edit = removePart(late, 'part-2');
        expect(edit).toMatchObject({ ok: true, note: 'The piece still ends after bar 2, as "drum" comes in on bar 2, beat 1. You can change that in the piece\'s Settings, under "Ends".' });
        expect(done(edit).parts).toEqual(late.parts.filter((p) => p.id !== 'part-2'));
        expect(done(edit).ends).toBe(8);
        expect(validateArrangement(done(edit))).toEqual([]);
    });

    it('a copy is in the lane under its original, the same in everything but its id and its name', () => {
        const arr = done(duplicatePart(done(setEntry(BAND, 'part-3', 4)), 'part-3'));
        expect(arr.parts.map((p) => p.id)).toEqual(['part-1', 'part-2', 'part-3', 'part-5', 'part-4']);
        const from = part(arr, 'part-3'), copy = part(arr, 'part-5');
        expect(copy.name).toBe('bells 2');
        expect(copy.music).toBe(from.music);
        expect({ ...copy, id: '', name: '' }).toEqual({ ...from, id: '', name: '' });
        expect(copy.entry.at).toBe(4);
        expect(validateArrangement(arr)).toEqual([]);
        expect(whyNot(duplicatePart(BAND, 'no-such-part'))).toBe('That part is not in the piece any more.');
    });

    it('moving a lane changes the order the parts are shown in and nothing that is heard', () => {
        const placed = done(setWhenShorter(done(setEntry(BAND, 'part-3', 4)), 'part-1', 'ostinato'));
        const up = movePart(placed, 'part-3', -1);
        expect(up.parts.map((p) => p.id)).toEqual(['part-1', 'part-3', 'part-2', 'part-4']);
        const down = movePart(up, 'part-1', 1);
        expect(down.parts.map((p) => p.id)).toEqual(['part-3', 'part-1', 'part-2', 'part-4']);
        for (const moved of [up, down]) {
            expect(lengthOf(moved)).toBe(lengthOf(placed));
            expect(moved.time).toBe(placed.time);
            for (const p of moved.parts) {
                // The part itself, where it lies, and every sound it makes: all as they were.
                expect(p).toBe(part(placed, p.id));
                expect(placementOf(moved, p)).toEqual(placementOf(placed, p));
                expect(soundOf(moved, { only: p.id }).sounds.map((h) => [h.at, h.gain])).toEqual(soundOf(placed, { only: p.id }).sounds.map((h) => [h.at, h.gain]));
            }
            expect(soundOf(moved).seconds).toBe(soundOf(placed).seconds);
            expect(soundOf(moved).clicks).toEqual(soundOf(placed).clicks);
        }
        // At either end a part stays where it is: the same piece is handed back.
        expect(movePart(placed, 'part-1', -1)).toBe(placed);
        expect(movePart(placed, 'part-4', 1)).toBe(placed);
        expect(movePart(placed, 'no-such-part', 1)).toBe(placed);
    });
});

describe('a part\'s name', () => {
    it('is tidied, and must be its own', () => {
        expect(part(done(renamePart(BAND, 'part-1', '  Year 3\t claves  ')), 'part-1').name).toBe('Year 3 claves');
        expect(whyNot(renamePart(BAND, 'part-1', '   '))).toBe('A part needs a name: it is written on its lane.');
        expect(whyNot(renamePart(BAND, 'part-1', 'x'.repeat(NAME_MOST + 1)))).toBe(`A part's name can be up to ${NAME_MOST} letters long.`);
        expect(part(done(renamePart(BAND, 'part-1', 'x'.repeat(NAME_MOST))), 'part-1').name).toHaveLength(NAME_MOST);
        expect(whyNot(renamePart(BAND, 'part-1', 'TUNE'))).toBe('Another part is called "TUNE". Each part needs a name of its own.');
        // Its own name in other capitals is its own.
        expect(part(done(renamePart(BAND, 'part-1', 'DRUM')), 'part-1').name).toBe('DRUM');
        expect(whyNot(renamePart(BAND, 'gone', 'x'))).toBe('That part is not in the piece any more.');
    });
});

describe('when a part comes in', () => {
    it('a board of cards comes in on any whole beat', () => {
        for (const at of [0, 1, 2, 5, 7]) expect(part(done(setEntry(BAND, 'part-3', at)), 'part-3').entry.at).toBe(at);
        for (const at of [-1, 1.5, NaN, Infinity]) expect(whyNot(setEntry(BAND, 'part-3', at))).toBe('A part comes in on a whole beat, from beat 1.');
        expect(whyNot(setEntry(BAND, 'part-3', ARRANGEMENT_LIMITS.beats.max + 1))).toBe('That is later than any piece lasts.');
        expect(whyNot(setEntry(BAND, 'gone', 0))).toBe('That part is not in the piece any more.');
    });

    it('a tune written in bars comes in on the first beat of a bar, said as a teacher counts', () => {
        expect(part(done(setEntry(BAND, 'part-2', 4)), 'part-2').entry.at).toBe(4);
        expect(part(done(setEntry(BAND, 'part-2', 8)), 'part-2').entry.at).toBe(8);
        for (const at of [1, 2, 3, 5]) expect(whyNot(setEntry(BAND, 'part-2', at))).toBe('"Tune" is written in bars, so it comes in on the first beat of a bar: beat 1, 5, 9 and so on.');
        const waltz = pieceOf([WALTZ, 'waltz.json']);
        expect(whyNot(setEntry(waltz, 'part-1', 4))).toBe('"waltz" is written in bars, so it comes in on the first beat of a bar: beat 1, 4, 7 and so on.');
        expect(done(setEntry(waltz, 'part-1', 3)).parts[0].entry.at).toBe(3);
    });

    it('coming in later makes the piece as much longer as its music needs, and no part\'s music is changed', () => {
        expect(lengthOf(BAND)).toBe(8);
        const later = done(setEntry(BAND, 'part-3', 6));
        expect(lengthOf(later)).toBe(12);
        for (const p of later.parts) expect(p.music).toBe(part(BAND, p.id).music);
    });

    it('a part that repeats cannot come in after the piece has ended', () => {
        const repeating = done(setWhenShorter(BAND, 'part-1', 'ostinato'));
        expect(whyNot(setEntry(repeating, 'part-1', 20))).toBe(
            '"drum" repeats and comes in on bar 6, beat 1, and the piece would then end after bar 2: "drum" would never be heard. Bring "drum" in earlier, or let it play once, first.',
        );
        expect(part(done(setEntry(repeating, 'part-1', 6)), 'part-1').entry.at).toBe(6);
    });

    it('a step that another part\'s repeat is in the way of: taking a part out keeps the piece its length, and any other is refused in that part\'s name', () => {
        // The example with its bells repeating from beat five. Without the tune, the fruit's four beats would be all the
        // piece, and the bells would never be heard. The tune can still be taken out: the piece keeps its two bars, as an
        // ending that is said, and says so, naming the part it is kept for.
        const ex = done(setWhenShorter(demoArrangement(), 'part-3', 'ostinato'));
        const without = removePart(ex, 'part-2');
        if (without === null || without.ok === false) throw new Error('the tune was not taken out');
        expect(without.arr.ends).toBe(8);
        expect(lengthOf(without.arr)).toBe(8);
        expect(without.note).toBe('The piece still ends after bar 2, as "Bells" comes in on bar 2, beat 1. You can change that in the piece\'s Settings, under "Ends".');
        expect(without.arr.parts.map((p) => p.id)).toEqual(['part-1', 'part-3', 'part-4']);
        // Bringing another part in earlier, where a third part's repeat would then come in after the end. The fruit
        // repeat from the start (the piece is as long with them repeating, so no ending is said) and then come in on
        // the second beat of the third bar, while the bells keep the piece going to the end of that bar.
        let late = done(setWhenShorter(done(setEntry(demoArrangement(), 'part-3', 8)), 'part-4', 'ostinato'));
        expect([late.ends, lengthOf(late)]).toEqual([undefined, 12]);
        late = done(setEntry(late, 'part-4', 9));
        const why = whyNot(setEntry(late, 'part-3', 0));
        // Said as the page counts: a bar and a beat of it, and the bar the piece would end after.
        expect(why).toBe('"Fruit" repeats and comes in on bar 3, beat 2, and the piece would then end after bar 2: "Fruit" would never be heard. Bring "Fruit" in earlier, or let it play once, first.');
        // The bars of a piece of cards: the part in the way is named there too.
        const cards = done(setTime(pieceOf([DRUM, 'drum.json'], [FRUIT, 'fruit.json'], [BELLS, 'bells.json']), 3));
        const five = done(setEntry(done(setWhenShorter(cards, 'part-3', 'ostinato')), 'part-3', 4));
        expect([five.ends, lengthOf(five)]).toEqual([undefined, 6]);
        expect(whyNot(setTime(five, null))).toMatch(/^"bells" repeats and comes in on beat 5, and the piece would then end after beat 4: /);
    });

    it('a piece cannot be made longer than it may be played', () => {
        const most = ARRANGEMENT_LIMITS.seconds;
        const slow = done(setTempo(BAND, ARRANGEMENT_LIMITS.tempo.min));
        const beats = Math.ceil((most / 60) * slow.tempo) + 8;
        expect(whyNot(setEntry(slow, 'part-3', beats))).toBe(`That would make the piece longer than ${most / 60} minutes at this tempo, which is the longest a piece may be.`);
    });
});

describe('what a part does when its music ends before the piece does', () => {
    it('the three choices are the owner\'s words, in the owner\'s order', () => {
        expect(WHEN_WORDS).toEqual([
            { value: 'once', label: 'Play once' }, { value: 'ostinato', label: 'Repeat' }, { value: 'silent', label: 'Play once, then show rests' },
        ]);
    });

    it('play once, repeat, or play once and then rest: where the part lies in the piece follows', () => {
        const drum = (arr: Arrangement) => placementOf(arr, part(arr, 'part-1'));
        expect(drum(BAND)).toEqual({ from: 0, to: 4, repeats: [] });
        expect(drum(done(setWhenShorter(BAND, 'part-1', 'ostinato')))).toEqual({ from: 0, to: 8, repeats: [4] });
        expect(drum(done(setWhenShorter(BAND, 'part-1', 'silent')))).toEqual({ from: 0, to: 8, repeats: [] });
        expect(whyNot(setWhenShorter(BAND, 'gone', 'once'))).toBe('That part is not in the piece any more.');
    });

    it('nothing repeats unless a teacher says so, and a repeat does not change how long the piece is', () => {
        expect(BAND.parts.map((p) => p.entry.whenShorter)).toEqual(['once', 'once', 'once', 'once']);
        expect(lengthOf(done(setWhenShorter(BAND, 'part-1', 'ostinato')))).toBe(lengthOf(BAND));
    });

    it('every part may repeat: the piece then keeps the length it had, as an ending that is said, and the step says so', () => {
        const one = pieceOf([DRUM, 'drum.json']);
        const alone = setWhenShorter(one, 'part-1', 'ostinato');
        expect(alone).toEqual({
            ok: true, arr: { ...one, ends: 4, parts: [{ ...one.parts[0], entry: { at: 0, whenShorter: 'ostinato' } }] },
            note: 'Every part repeats now, so the piece still ends after beat 4. You can change that in the piece\'s Settings, under "Ends".',
        });
        // With another part that ends by itself, nothing is said and no ending is: the bells say where the piece ends.
        const two = setWhenShorter(pieceOf([DRUM, 'drum.json'], [BELLS, 'bells.json']), 'part-1', 'ostinato');
        expect(two.ok && two.note).toBeUndefined();
        expect(done(two).ends).toBeUndefined();
        const both = setWhenShorter(done(two), 'part-2', 'ostinato');
        expect(both).toMatchObject({ ok: true, note: 'Every part repeats now, so the piece still ends after beat 4. You can change that in the piece\'s Settings, under "Ends".' });
        expect([done(both).ends, lengthOf(done(both))]).toEqual([4, 4]);
        expect(validateArrangement(done(both))).toEqual([]);
        // Choosing what a part already does is no step at all; and either may still rest.
        expect(setWhenShorter(done(two), 'part-1', 'ostinato')).toEqual({ ok: true, arr: done(two) });
        expect(setWhenShorter(done(two), 'part-2', 'silent').ok).toBe(true);
    });

    it('a part set to repeat never makes the piece shorter: every part may repeat, in whichever order they are set', () => {
        // The example with its tune repeating too: without it, only the bells and the fruit would say where the piece
        // ends, and they do (after the bells, where the tune ended too): the piece is as long, and no ending is said.
        const ex = done(setWhenShorter(demoArrangement(), 'part-2', 'ostinato'));
        expect([ex.ends, lengthOf(ex)]).toEqual([undefined, 8]);
        // Were the bells to repeat as well, only the fruit's four beats would say where it ends: before the bells come
        // in. The piece keeps its two bars, as an ending that is said, and says so beside the list.
        const both = setWhenShorter(ex, 'part-3', 'ostinato');
        expect(both.ok === true ? both.note : undefined).toBe('The piece still ends after bar 2, as "Bells" comes in on bar 2, beat 1. You can change that in the piece\'s Settings, under "Ends".');
        expect([done(both).ends, lengthOf(done(both))]).toEqual([8, 8]);
        expect(validateArrangement(done(both))).toEqual([]);
        // The bells first and then the tune: the same piece.
        const other = done(setWhenShorter(done(setWhenShorter(demoArrangement(), 'part-3', 'ostinato')), 'part-2', 'ostinato'));
        expect(other).toEqual(done(both));
    });
});

describe('how a part is shown', () => {
    const choices = (arr: Arrangement, id: string) => shownChoices(arr, part(arr, id)).map((c) => c.label);
    const ALL = pieceOf([DRUM, 'drum.json'], [FRUIT, 'fruit.json'], [BELLS, 'bells.json'], [HANDS, 'hands.json'], [NOTES, 'notes.json'], [TUNE, 'My Notation board.json'], [SCALE, 'scale.json']);

    it('each part is offered the ways its own music has the cards or the notes for, and the way it is shown now is among them', () => {
        // Every rhythm the cards make can be written on a line. One with a held sound has syllables for it and no fruit; one
        // of fruit's own shapes has both.
        expect(choices(ALL, 'part-1')).toEqual(['Notes on a line', 'Syllables']);
        expect(choices(ALL, 'part-2')).toEqual(['Notes on a line', 'Syllables', 'Fruit characters']);
        // Scale points in the key of C are also the pitches C to high C.
        expect(choices(ALL, 'part-3')).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Stave cards']);
        expect(choices(ALL, 'part-4')).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Stave cards']);
        // Written pitches have no do: no bells and no hand signs.
        expect(choices(ALL, 'part-5')).toEqual(['The stave', 'Syllables', 'Written note cards', 'Stave cards']);
        // The tune in G: each note is the bell of its scale point, as the three lanes of a tune show it (the F sharp under
        // do is ti). It has an F sharp, which no card of written pitches has.
        expect(choices(ALL, 'part-6')).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs']);
        // The tune in C from C to high C has a card of every kind for every note.
        expect(choices(ALL, 'part-7')).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Stave cards']);
        for (const p of ALL.parts) expect(shownChoices(ALL, p).some((c) => sameLane(c.shown, p.shown)), p.name).toBe(true);
    });

    it('written note cards, which are pitch names alone, are offered where no other part is do re mi, and to a part that is set so already', () => {
        const WITH = 'Written note cards';
        const without = (...ids: string[]) => ids.reduce((arr, id) => done(removePart(arr, id)), ALL);
        // One other part in bells or hand signs is enough; that part itself may be shown so, since it is then neither.
        expect(choices(without('part-4'), 'part-7')).not.toContain(WITH);
        expect(choices(without('part-3'), 'part-7')).not.toContain(WITH);
        expect(choices(without('part-4'), 'part-3')).toContain(WITH);
        expect(choices(without('part-3'), 'part-4')).toContain(WITH);
        expect(choices(without('part-3', 'part-4'), 'part-7')).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', WITH, 'Stave cards']);
        // It stays in the list of a part that has it, whatever comes beside it: what is chosen is always there to be seen.
        expect(choices(ALL, 'part-5')).toContain(WITH);
        expect(done(setShown(ALL, 'part-5', { as: 'cards', set: 'notation' })).parts[4].shown).toEqual({ as: 'cards', set: 'notation' });
        expect(choices(done(setShown(ALL, 'part-5', { as: 'cards', set: 'notation' })), 'part-5')).not.toContain(WITH);
    });

    it('every way offered can be drawn, and choosing it changes only how the part is shown', () => {
        for (const p of ALL.parts) {
            for (const choice of shownChoices(ALL, p)) {
                const arr = done(setShown(ALL, p.id, choice.shown));
                const now = part(arr, p.id);
                expect(now.shown).toEqual(choice.shown);
                expect(laneOf(arr, now).ok, `${p.name} as ${choice.label}`).toBe(true);
                expect({ ...now, shown: null }).toEqual({ ...p, shown: null });
                expect(now.music).toBe(p.music);
                expect(soundOf(arr, { only: p.id }).sounds.map((h) => [h.at, h.gain])).toEqual(soundOf(ALL, { only: p.id }).sounds.map((h) => [h.at, h.gain]));
            }
        }
    });

    it('a way its music has no cards for is refused, with why', () => {
        expect(whyNot(setShown(ALL, 'part-1', { as: 'stave', colours: false, names: true }))).toBe('"drum" is a rhythm: it has no pitches to write on the stave.');
        expect(whyNot(setShown(ALL, 'part-1', { as: 'cards', set: 'pitch' }))).toBe('"drum" is a rhythm, and these cards are not rhythm cards.');
        expect(whyNot(setShown(ALL, 'part-1', { as: 'cards', set: 'rhythm' }))).toBe('"drum" has a rhythm these cards have no card for (2 beats with one sound).');
        expect(whyNot(setShown(ALL, 'part-3', { as: 'line' }))).toBe('"bells" is a tune: a line has no places for its pitches.');
        expect(whyNot(setShown(ALL, 'part-5', { as: 'cards', set: 'pitch' }))).toBe('"notes" is written pitches, which have no do, so it has no bells.');
        expect(whyNot(setShown(ALL, 'part-6', { as: 'cards', set: 'pitches' }))).toBe('A note of "Tune" has no card among these: they are the pitches from middle C up to the C above, with no sharps or flats.');
        // Scale points laid on a board are the bells they were: one above the high do has no bell.
        const high: Arrangement = { ...ALL, parts: ALL.parts.map((p) => (p.id === 'part-3' && p.music.kind === 'pitch'
            ? { ...p, music: { ...p.music, definition: { ...p.music.definition, events: [{ id: 'card-1', degree: 2, octave: 1, beats: 4 }] } } } : p)) };
        expect(whyNot(setShown(high, 'part-3', { as: 'cards', set: 'handsigns' }))).toBe('A note of "bells" has no hand sign: they go from do up to the high do.');
        expect(whyNot(setShown(ALL, 'gone', { as: 'cards', set: 'pitch' }))).toBe('That part is not in the piece any more.');
    });

    it('a tune put on the stave for the first time has its pitches named and no colours; one that was on it keeps what it had', () => {
        const bells = shownChoices(ALL, part(ALL, 'part-3'))[0];
        expect(bells.shown).toEqual({ as: 'stave', colours: false, names: true });
        const coloured: Arrangement = { ...ALL, parts: ALL.parts.map((p) => (p.id === 'part-6' ? { ...p, shown: { as: 'stave', colours: true, names: false } } : p)) };
        expect(shownChoices(coloured, part(coloured, 'part-6'))[0].shown).toEqual({ as: 'stave', colours: true, names: false });
    });

    it('two ways are the same lane where they are the same cards, or both the stave whatever its look', () => {
        expect(sameLane({ as: 'stave', colours: true, names: false }, { as: 'stave', colours: false, names: true })).toBe(true);
        expect(sameLane({ as: 'cards', set: 'pitch' }, { as: 'cards', set: 'pitch' })).toBe(true);
        expect(sameLane({ as: 'cards', set: 'pitch' }, { as: 'cards', set: 'handsigns' })).toBe(false);
        expect(sameLane({ as: 'stave', colours: false, names: true }, { as: 'cards', set: 'notation' })).toBe(false);
        expect(sameLane({ as: 'cards', set: 'notation' }, { as: 'stave', colours: false, names: true })).toBe(false);
        expect(sameLane({ as: 'line' }, { as: 'line' })).toBe(true);
        for (const other of [{ as: 'cards', set: 'syllables' }, { as: 'stave', colours: false, names: true }] as const) {
            expect([sameLane({ as: 'line' }, other), sameLane(other, { as: 'line' })], other.as).toEqual([false, false]);
        }
    });

    it('a piece says the version that what is in it needs: 2 from when a rhythm is first on a line until none is, and 1 with none', () => {
        const inCards = done(setShown(pieceOf([DRUM, 'drum.json']), 'part-1', { as: 'cards', set: 'syllables' }));
        expect([pieceOf([DRUM, 'drum.json']).version, inCards.version, pieceOf([FRUIT, 'fruit.json'], [BELLS, 'bells.json']).version]).toEqual([2, 1, 1]);
        // Brought in beside others, copied, taken out: whatever the step, and whichever part it is done to.
        const both = done(addPart(inCards, DRUM, { file: 'again.json' }));
        expect([both.version, both.parts.map((p) => p.shown.as)]).toEqual([2, ['cards', 'line']]);
        expect(done(duplicatePart(both, 'part-1')).version).toBe(2);
        expect(done(removePart(both, 'part-2')).version).toBe(1);
        expect(done(removePart(both, 'part-1')).version).toBe(2);
        expect(done(setTempo(inCards, 90)).version).toBe(1);
        // An older piece's rhythm put on a line and back again is the piece it was, to the letter.
        const there = done(setShown(inCards, 'part-1', { as: 'line' }));
        expect(there.version).toBe(2);
        expect(JSON.stringify(done(setShown(there, 'part-1', { as: 'cards', set: 'syllables' })))).toBe(JSON.stringify(inCards));
    });
});

describe('the piece\'s name, tempo and time', () => {
    it('its name is tidied, and it has one', () => {
        expect(done(setTitle(BAND, '  Spring \n concert ')).title).toBe('Spring concert');
        expect(whyNot(setTitle(BAND, ' '))).toBe('The piece needs a name.');
        expect(whyNot(setTitle(BAND, 'x'.repeat(TITLE_MOST + 1)))).toBe(`The piece's name can be up to ${TITLE_MOST} letters long.`);
        expect(done(setTitle(BAND, 'x'.repeat(TITLE_MOST))).title).toHaveLength(TITLE_MOST);
    });

    it('its tempo is the one tempo every part is played at: a whole number within the model\'s limits', () => {
        const { min, max } = ARRANGEMENT_LIMITS.tempo;
        const fast = done(setTempo(BAND, 132));
        expect(fast.tempo).toBe(132);
        for (const p of fast.parts) expect(p).toBe(part(BAND, p.id));
        expect(done(setTempo(BAND, min)).tempo).toBe(min);
        expect(done(setTempo(BAND, max)).tempo).toBe(max);
        for (const bad of [min - 1, max + 1, 90.5, NaN, Infinity]) expect(whyNot(setTempo(BAND, bad))).toBe(`The tempo is a whole number of beats a minute, from ${min} to ${max}.`);
        // The beats fall where the tempo puts them: at twice the tempo, in half the time.
        const at = (arr: Arrangement) => soundOf(arr, { only: 'part-3' }).sounds.map((h) => h.at);
        const slow = done(setTempo(BAND, 60)), quick = done(setTempo(BAND, 120));
        const gap = (times: number[]) => times[1] - times[0];
        expect(gap(at(slow))).toBeCloseTo(2 * gap(at(quick)), 9);
    });

    it('a piece of boards of cards alone can be given 2, 3 or 4 beats in a bar, or none, and its parts are not changed', () => {
        const cards = frozen(pieceOf([DRUM, 'drum.json'], [BELLS, 'bells.json']));
        expect(TIMES).toEqual([null, 2, 3, 4]);
        for (const time of [2, 3, 4]) {
            const arr = done(setTime(cards, time));
            expect(arr.time).toBe(time);
            expect(arr.parts).toBe(cards.parts);
            expect(validateArrangement(arr)).toEqual([]);
            // The piece goes on to the end of its bar.
            expect(lengthOf(arr)).toBe(Math.ceil(4 / time) * time);
        }
        expect(done(setTime(done(setTime(cards, 3)), null)).time).toBe(null);
        for (const bad of [0, 1, 5, 6, 2.5, -4]) expect(whyNot(setTime(cards, bad))).toBe('A piece has 2, 3 or 4 beats in a bar, or no bars.');
        // The time it has already is no change.
        expect(setTime(cards, null)).toEqual({ ok: true, arr: cards });
    });

    it('while a part is written in bars the time is that part\'s, and not to be chosen', () => {
        for (const time of [null, 2, 3]) expect(whyNot(setTime(BAND, time))).toBe('"Tune" is written in 4 beats in a bar, so the piece is too. A piece of boards of cards alone can be given any time, or none.');
        expect(setTime(BAND, 4)).toEqual({ ok: true, arr: BAND });
        expect(timeFixedBy(pieceOf([DRUM, 'drum.json'], [SCALE, 'scale.json'], [TUNE, 'My Notation board.json']))?.name).toBe('scale');
    });
});

describe('what is said of a part', () => {
    it('what it was made as, and how long its own music is', () => {
        // Shown on a line, a rhythm is one, whichever cards it was made of: neither a syllable nor a fruit is in its lane.
        expect(BAND.parts.map(kindWords)).toEqual(['Rhythm, 4 beats', 'Tune on the stave, 8 beats', 'Bells, 4 beats', 'Fruit characters, 4 beats']);
        const [drum, , , fruit] = BAND.parts;
        expect(kindWords(done(setShown(BAND, drum.id, { as: 'cards', set: 'syllables' })).parts[0])).toBe('Syllables, 4 beats');
        expect(kindWords(done(setShown(BAND, fruit.id, { as: 'line' })).parts[3])).toBe('Rhythm, 4 beats');
        expect(kindWords(pieceOf([HANDS, 'h.json']).parts[0])).toBe('Hand signs, 4 beats');
        // As the list of ways to show a part calls them, and the app does.
        expect(kindWords(pieceOf([NOTES, 'n.json']).parts[0])).toBe('Written note cards, 4 beats');
        expect(shownChoices(BAND, BAND.parts[2]).map((c) => c.label)).toContain('Written note cards');
        const one = cardBoard('one.json', 'syllables', [['ta']], { title: 'My Syllable board' }).music;
        expect(kindWords(done(setShown(pieceOf([one, 'one.json']), 'part-1', { as: 'cards', set: 'syllables' })).parts[0])).toBe('Syllables, 1 beat');
        // A part made from cards this version does not know is still a rhythm or a tune.
        const from = (p: Part, set: string): Part => ({ ...p, from: { ...p.from, set } });
        expect(kindWords(from(fruit, 'spoons'))).toBe('Rhythm, 4 beats');
        expect(kindWords(from(BAND.parts[2], 'kazoos'))).toBe('Tune, 4 beats');
        expect(kindWords(from(BAND.parts[2], 'constructor'))).toBe('Tune, 4 beats');
    });

    it('the file it was brought from, where that is known', () => {
        expect(fromWords(BAND.parts[0])).toBe('From the file "drum.json".');
        expect(fromWords(done(addPart(null, DRUM)).parts[0])).toBe('');
        expect(demoArrangement().parts.map(fromWords)).toEqual(['', '', '', '']);
    });

    it('a part that was brought from nowhere (the model allows one) is said by its music alone', () => {
        const bare = (p: Part): Part => ({ ...p, from: null });
        expect(validateArrangement({ ...BAND, parts: BAND.parts.map(bare) })).toEqual([]);
        expect(BAND.parts.map(bare).map(kindWords)).toEqual(['Rhythm, 4 beats', 'Tune, 8 beats', 'Tune, 4 beats', 'Rhythm, 4 beats']);
        expect(BAND.parts.map(bare).map(fromWords)).toEqual(['', '', '', '']);
    });
});

describe('a step that changes nothing gives back the piece it was given, so there is nothing for Undo to take', () => {
    const same: readonly (readonly [string, (arr: Arrangement) => Edit])[] = [
        ['a name typed as it was, with a space after it', (arr) => renamePart(arr, 'part-1', 'drum ')],
        ['the beat it comes in on already', (arr) => setEntry(arr, 'part-3', 0)],
        ['what it does already when its music ends', (arr) => setWhenShorter(arr, 'part-1', 'once')],
        ['the way it is shown already', (arr) => setShown(arr, 'part-3', { as: 'cards', set: 'pitch' })],
        ['the stave it is on already, whatever look is asked for it', (arr) => setShown(arr, 'part-2', BAND.parts[1].shown)],
        ['the piece\'s name as it was', (arr) => setTitle(arr, ` ${arr.title} `)],
        ['the tempo it has', (arr) => setTempo(arr, arr.tempo)],
        ['the bars it has', (arr) => setTime(arr, arr.time)],
    ];
    it.each(same)('%s', (_, step) => {
        const edit = step(BAND);
        expect(edit.ok).toBe(true);
        expect(edit.ok === true && edit.arr).toBe(BAND);
        expect(edit.ok === true && edit.note).toBeUndefined();
    });
});

describe('every step leaves what it was given as it was, and the music each part was brought in with', () => {
    const steps: readonly (readonly [string, (arr: Arrangement) => Edit | Arrangement | null])[] = [
        ['a board added', (arr) => addPart(arr, SCALE, { file: 'scale.json' })],
        ['a part taken out', (arr) => removePart(arr, 'part-4')],
        ['a part copied', (arr) => duplicatePart(arr, 'part-1')],
        ['a lane moved', (arr) => movePart(arr, 'part-2', 1)],
        ['a part named', (arr) => renamePart(arr, 'part-1', 'Claves')],
        ['a part brought in later', (arr) => setEntry(arr, 'part-3', 4)],
        ['a tune brought in a bar later', (arr) => setEntry(arr, 'part-2', 4)],
        ['a part made to repeat', (arr) => setWhenShorter(arr, 'part-1', 'ostinato')],
        ['a part made to rest to the end', (arr) => setWhenShorter(arr, 'part-4', 'silent')],
        ['a part shown another way', (arr) => setShown(arr, 'part-3', { as: 'cards', set: 'handsigns' })],
        ['the piece named', (arr) => setTitle(arr, 'Spring')],
        ['the tempo changed', (arr) => setTempo(arr, 100)],
        ['a step refused', (arr) => setEntry(arr, 'part-2', 3)],
    ];

    it.each(steps)('%s', (_, step) => {
        const before = JSON.stringify(BAND);
        const result = step(BAND);
        // BAND is frozen all the way down: a step that wrote to it would have thrown. It reads the same, too.
        expect(JSON.stringify(BAND)).toBe(before);
        const arr = result === null ? null : 'ok' in result ? (result.ok ? result.arr : null) : result;
        if (!arr) return;
        expect(validateArrangement(arr)).toEqual([]);
        for (const p of arr.parts) {
            const was = BAND.parts.find((q) => q.id === p.id);
            // The very same music as it was brought in with; a copy of a part has its original's.
            if (was) expect(p.music, p.name).toBe(was.music);
            else if (p.name.startsWith('drum')) expect(p.music).toBe(BAND.parts[0].music);
        }
    });
});
