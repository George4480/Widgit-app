// A part opened on the page it was made on, and the piece brought up to date with it (src/teach/arrangement.ts, boardOf;
// src/teach/arrangement-edit.ts, updatePart).
//
// The owner, 28 December 2026: "Allow teachers to open a part in its original creator, adapt it and explicitly update the
// arrangement with the revised copy. Do not automatically overwrite the original or silently propagate edits across other
// arrangements." So: what a page is given to open is the part's own music and nothing made up; an update changes that part
// and no other; and whatever else has to change with it is said.
import { describe, expect, it } from 'vitest';
import { validateArrangement, type Arrangement, type Part } from '../../src/music/arrangement';
import type { PitchDefinition } from '../../src/music/pitch';
import type { RhythmDefinition } from '../../src/music/rhythm';
import { tuneOf } from '../../src/notation/stave-board';
import { resourceProblem, type BoardResource } from '../../src/project/resources';
import { boardOf, digestOf, laneOf, madeIn, partOf } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { songArrangement } from '../../src/teach/arrangement-song';
import {
    addPart, duplicatePart, partsToAdapt, renamePart, setEnds, setEntry, setLoudness, setShown, setTimes, setTonic, setVoice, setWhenShorter, tonalProposals, updatePart, type Edit,
} from '../../src/teach/arrangement-edit';
import { compileBoard } from '../../src/teach/compile-board';
import { staveMusicOf } from '../../src/teach/compile-stave';
import { CARD_BEATS, RESOURCE_SETS, cardOfEvent, resourceSetFor } from '../../src/teach/resource-sets';
import { RELEASE_TUNE, cardBoard, staveBoard, tuneOfSteps, type BoardCard } from '../e2e/support/boards';

const WHEN = '2026-12-28T21:00:00.000Z';

const DRUM = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'Drum pattern', tempo: 72, instrument: 'drum', countIn: 2 }).music;
const FRUIT = cardBoard('fruit.json', 'rhythm', [['beet'], ['cherry'], ['shh'], ['avocado']], { title: 'Fruit' }).music;
const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'Two bells', tonic: 62, sound: 'xylophone' }).music;
const HANDS = cardBoard('hands.json', 'handsigns', [['hand-do', 1], ['hand-mi', 1], ['hand-do-high', 2]], { title: 'Hands' }).music;
const NOTES = cardBoard('notes.json', 'pitches', [['pitch-c4', 1], ['pitch-e4', 1], ['pitch-g4', 2]], { title: 'Notes' }).music;
const OLD_STAVE = cardBoard('old.json', 'notation', [['staff-c4', 1], ['staff-e4', 3]], { title: 'Old stave cards' }).music;
/** Two bars of 4/4 in G, with an F sharp held over the bar line and a rest; coloured. */
const TUNE = staveBoard('tune.json', { ...RELEASE_TUNE, colours: true, names: false }).music;
/** A bar of 4/4 in C: C, D, E, high C. */
const SCALE = staveBoard('scale.json', tuneOfSteps([[-2, 1], [-1, 1], [0, 1], [5, 1]])).music;
/** The release tune again, plain: a piece in G. */
const RELEASE = staveBoard('g.json', RELEASE_TUNE).music;
/** A bar of 4/4 in C with no F: written note cards have each of its pitches. */
const SCALE_LOW = staveBoard('low.json', tuneOfSteps([[-2, 1], [0, 1], [2, 1], [3, 1]])).music;
/** A bar of 4/4 in C from F up: a tune the stave here can also write in G, a fourth lower. */
const SCALE_HIGH = staveBoard('high.json', tuneOfSteps([[1, 1], [2, 1], [3, 1], [5, 1]])).music;
/** A bar of 3/4 in C. */
const WALTZ = staveBoard('waltz.json', tuneOfSteps([[-2, 1], [0, 1], [2, 1]], { time: 3 })).music;

const done = (edit: Edit | null): Arrangement => {
    if (edit === null) throw new Error('the piece has no parts left');
    if (edit.ok === false) throw new Error(edit.why);
    expect(validateArrangement(edit.arr)).toEqual([]);
    return edit.arr;
};
const noteOf = (edit: Edit): string | undefined => { done(edit); return edit.ok ? edit.note : undefined; };
const whyNot = (edit: Edit): string => {
    if (edit.ok !== false) throw new Error('the step was done');
    return edit.why;
};
const pieceOf = (...boards: readonly (readonly [BoardResource, string])[]): Arrangement => boards.reduce<Arrangement | null>((arr, [board, file]) => done(addPart(arr, board, { file, on: WHEN })), null)!;
const part = (arr: Arrangement, id: string): Part => arr.parts.find((p) => p.id === id)!;
const boardFor = (p: Part): BoardResource => {
    const read = boardOf(p);
    if (read.ok === false) throw new Error(read.why);
    return read.board;
};
const noBoard = (p: Part): string => {
    const read = boardOf(p);
    return read.ok === false ? read.why : 'it was given';
};

function frozen<T>(value: T): T {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const v of Object.values(value)) frozen(v);
    }
    return value;
}

/** The cards a board's music is, in order: what its page lays out. */
const cardsOf = (board: BoardResource): BoardCard[] => {
    const set = resourceSetFor(board.set)!;
    return board.definition.events.map((e): BoardCard => (set.timing === 'held' ? [cardOfEvent(set, e)!, e.beats] : [cardOfEvent(set, e)!]));
};
/** A board as its page compiles it again, with nothing changed on it: a stave's from its tune, the others' from their cards. */
const madeAgain = (board: BoardResource): BoardResource => {
    const { title, tempo, countIn } = board.definition;
    if (board.stave) return staveMusicOf(tuneOf(board.definition as PitchDefinition, board.stave)!, { title, tempo, sound: board.sound.sound!, beat: board.sound.beat, countIn });
    const { instrument, sound } = board.sound;
    return cardBoard('again.json', board.set, cardsOf(board), {
        title, tempo, countIn, beat: board.sound.beat, ...(instrument ? { instrument } : {}), ...(sound ? { sound } : {}),
        ...(board.set === 'pitch' || board.set === 'handsigns' ? { tonic: (board.definition as PitchDefinition).tonic } : {}),
    }).music;
};

const KINDS = [
    ['syllables', DRUM], ['fruit characters', FRUIT], ['bells, in their own key', BELLS], ['hand signs', HANDS], ['written note cards', NOTES], ['a tune on the stave', TUNE],
] as const;

describe('a part as the board it was made on', () => {
    for (const [name, board] of KINDS) {
        it(`${name}: the board the part was made from, whole, and one its page can make again without a change`, () => {
            const p = partOf(board, { id: 'part-1', name: 'A part', on: WHEN });
            const back = boardFor(p);
            expect(back).toEqual(board);
            expect(digestOf(back)).toBe(p.from!.digest);
            expect(resourceProblem(back)).toBeNull();
            // Laid out and compiled again with nothing touched, it is the same music to the last event.
            expect(madeAgain(back)).toEqual(board);
        });
    }

    it('is a copy: what a page does to it is not done to the part', () => {
        const p = frozen(partOf(BELLS, { id: 'part-1', name: 'Bells' }));
        const back = boardFor(p).definition as unknown as { tempo: number; events: unknown[] };
        back.events.pop();
        back.tempo = 150;
        expect(p.music.definition.events).toHaveLength(2);
        expect(p.music.definition.tempo).toBe(60);
    });

    it('is the part\'s own music, not as this piece plays it: its own key and tempo, where the piece has moved it to another key', () => {
        const arr = done(setTonic(pieceOf([TUNE, 'tune.json'], [BELLS, 'bells.json']), 'part-2', 55 + 12));
        expect(part(arr, 'part-2').tonic).toBe(67);
        expect(boardFor(part(arr, 'part-2')).definition).toEqual(BELLS.definition);
    });

    it('is on the sound the part has in the piece now, and the stave as its lane is there; a tune shown another way has its pitches named and no colours', () => {
        const arr = pieceOf([TUNE, 'tune.json'], [DRUM, 'drum.json']);
        expect(boardFor(part(done(setVoice(arr, 'part-1', 'organ')), 'part-1')).sound).toEqual({ sound: 'organ', beat: true });
        expect(boardFor(part(done(setVoice(arr, 'part-2', 'claves')), 'part-2')).sound).toEqual({ instrument: 'claves', beat: true });
        expect(boardFor(part(done(setShown(arr, 'part-1', { as: 'stave', colours: false, names: true })), 'part-1')).stave).toEqual({ colours: false, names: true });
        expect(boardFor(part(done(setShown(arr, 'part-1', { as: 'cards', set: 'syllables' })), 'part-1')).stave).toEqual({ colours: false, names: true });
        // The steady beat is the piece's and not a part's: the board has it, as a new one does.
        const quiet = partOf({ ...DRUM, sound: { ...DRUM.sound, beat: false } }, { id: 'part-1', name: 'Drum' });
        expect(boardFor(quiet).sound.beat).toBe(true);
    });

    it('each part of the example piece can go back to where it was made', () => {
        expect(demoArrangement().parts.map((p) => boardFor(p).set)).toEqual(['syllables', 'notation', 'pitch', 'rhythm']);
    });

    it('stave cards, which no page makes now, are not put on the stave: that would give them a key and bars they never had', () => {
        const p = partOf(OLD_STAVE, { id: 'part-1', name: 'Old cards' });
        expect(noBoard(p)).toBe('"Old cards" was made from stave cards, which no page makes any more. Make it again on Notation\'s stave, or in Pitch with written note cards.');
    });

    it('the page it is said to be from is the one its board was made on; where the piece does not say, the one that makes its kind of music', () => {
        const from = (board: BoardResource) => madeIn(partOf(board, { id: 'part-1', name: 'X' }));
        expect([DRUM, FRUIT, BELLS, HANDS, NOTES, OLD_STAVE, TUNE].map(from)).toEqual(['rhythm', 'rhythm', 'pitch', 'pitch', 'pitch', 'notation', 'notation']);
        const unknown = (board: BoardResource) => madeIn({ ...partOf(board, { id: 'part-1', name: 'X' }), from: null });
        expect([DRUM, BELLS, OLD_STAVE, TUNE].map(unknown)).toEqual(['rhythm', 'pitch', 'pitch', 'notation']);
        expect(madeIn({ ...partOf(BELLS, { id: 'part-1', name: 'X' }), from: { ...partOf(BELLS, { id: 'part-1', name: 'X' }).from!, set: 'kazoos' } })).toBe('pitch');
    });

    it('a tune with beats of several notes is no board: no page writes one, and no saved board holds one', () => {
        const melody = songArrangement('song').parts[0];
        expect(noBoard(melody)).toBe('"Melody" has beats of several notes, which no page here can write yet.');
        // Whichever page it says it came from: it is its music that no page writes.
        expect(noBoard({ ...melody, from: { set: 'stave', title: 'Melody', digest: '0' } })).toBe('"Melody" has beats of several notes, which no page here can write yet.');
        expect(madeIn(melody)).toBe('notation');
    });

    it('nothing is made up for what a page cannot have: each is said', () => {
        const bells = partOf(BELLS, { id: 'part-1', name: 'Bells' }), drum = partOf(DRUM, { id: 'part-1', name: 'Drum' }), tune = partOf(TUNE, { id: 'part-1', name: 'Tune' });
        expect(noBoard({ ...bells, from: null })).toBe('It is not known which page "Bells" was made on.');
        expect(noBoard({ ...bells, from: { ...bells.from!, set: 'drums-of-tomorrow' } })).toBe('It is not known which page "Bells" was made on.');
        expect(noBoard({ ...bells, sound: { ...bells.sound, voice: 'harp' } })).toBe('"Bells" is played on a sound this version does not have. Choose another for it first.');
        // A rhythm's instrument does not play a tune.
        expect(noBoard({ ...bells, sound: { ...bells.sound, voice: 'drum' } })).toContain('a sound this version does not have');
        const pitched = (change: Partial<PitchDefinition>): Part => ({ ...bells, music: { ...bells.music, definition: { ...(bells.music.definition as PitchDefinition), ...change } } as Part['music'] });
        expect(noBoard(pitched({ tonic: 70 }))).toBe('Pitch cannot open "Bells": it is in a key that page does not have.');
        expect(noBoard(pitched({ events: [{ id: 'card-1', degree: 3, octave: 1, beats: 1 }] }))).toBe('Pitch cannot open "Bells": it has no card for one of its notes.');
        expect(noBoard(pitched({ events: [{ id: 'card-1', degree: null, octave: 0, beats: 1 }] }))).toBe('Pitch cannot open "Bells": it has no card for one of its notes.');
        const split = { ...drum, music: { ...drum.music, definition: { ...(drum.music.definition as RhythmDefinition), events: [{ id: 'card-1', beats: 1, onsets: [[0, 1], [1, 3], [2, 3]] }] } } as Part['music'] };
        expect(noBoard(split)).toBe('Rhythm cannot open "Drum": it has no card for one of its rhythms.');
        const five = { ...tune, music: { ...tune.music, definition: { ...(tune.music.definition as PitchDefinition), beatsPerBar: 5 } } as Part['music'] };
        expect(noBoard(five)).toBe('Notation cannot open "Tune": its stave cannot write it.');
        // Music that is not what its page makes: a tune said to be from the stave and in no bars, or with do for its tonic.
        for (const music of [{ ...tune.music, bars: false }, { ...tune.music, tonal: 'do' }]) {
            expect(noBoard({ ...tune, music: music as Part['music'] })).toBe('Notation cannot open "Tune": its music is not as that page makes it.');
        }
    });
});

describe('the part to open where it was made, for the tunes of a piece to be in one key', () => {
    const inKey = (name: string, tonic: number): readonly [BoardResource, string] => [cardBoard(`${name}.json`, 'pitch', [['do', 2], ['sol', 2]], { title: name, tonic }).music, `${name}.json`];
    const tune = [RELEASE, 'tune.json'] as const;   // in G, which no bells here can be in: they go from B flat to F
    /** What may be tried in the piece, and what may be opened for it. */
    const ways = (arr: Arrangement): { tried: string[]; opened: string[] } => {
        const offers = tonalProposals(arr);
        return { tried: offers.map((o) => o.label), opened: partsToAdapt(arr, offers).map((id) => part(arr, id).name) };
    };

    it('is one whose own page has the key: first the one that the key is offered to', () => {
        // The tune is in F, and a board of bells can be made in F.
        const inF = staveBoard('f.json', tuneOfSteps([[1, 1], [2, 1], [3, 1], [5, 1]], { tonic: 53 })).music;
        expect(ways(pieceOf([inF, 'tune.json'], inKey('bells', 60)))).toEqual({ tried: ['Try "bells" in F'], opened: ['bells'] });
        // Each of several that can.
        expect(ways(pieceOf([inF, 'tune.json'], inKey('one', 60), inKey('two', 62)))).toEqual({ tried: ['Try "one" in F', 'Try "two" in F'], opened: ['one', 'two'] });
    });

    it('or the other tune, where theirs has not: the example\'s bells cannot be made in G, and its tune can in C', () => {
        expect(ways(demoArrangement())).toEqual({ tried: ['Try "Bells" in G'], opened: ['Tune'] });
        expect(ways(pieceOf(tune, inKey('one', 60), inKey('two', 60))).opened, 'with two sets of bells in C, too').toEqual(['tune']);
        // One that was made in F, and put in C for this piece: its own page has it in F as it is, and the other's can be put in C.
        const moved = done(setTonic(pieceOf(inKey('one', 65), inKey('two', 65)), 'part-2', 60));
        expect(ways(moved)).toEqual({ tried: ['Try "two" in F'], opened: ['one'] });
    });

    it('and none where no page could settle it: it would be opened with nothing to be done about it there', () => {
        // The stave has no E, and the bells no G.
        expect(ways(pieceOf(tune, inKey('bells', 64)))).toEqual({ tried: ['Try "bells" in G'], opened: [] });
        // The tune could be put in C or in D, and would be in two keys with the other of them still.
        expect(ways(pieceOf(tune, inKey('one', 60), inKey('two', 62)))).toEqual({ tried: ['Try "one" in G', 'Try "two" in G'], opened: [] });
        // Two tunes in G: with one of them changed there would be as many keys as before.
        expect(ways(pieceOf(tune, [TUNE, 'other.json'], inKey('bells', 60)))).toEqual({ tried: ['Try "bells" in G'], opened: [] });
        // One that no page can open. (Its key can still be tried here.)
        const demo = demoArrangement(), unknown = { ...demo, parts: demo.parts.map((p) => (p.name === 'Tune' ? { ...p, from: null } : p)) };
        expect(ways(unknown)).toEqual({ tried: ['Try "Bells" in G'], opened: [] });
        // And none where they agree, or have no key to agree in.
        expect(ways(pieceOf(inKey('one', 60), inKey('two', 60), [NOTES, 'notes.json'], [DRUM, 'drum.json']))).toEqual({ tried: [], opened: [] });
    });
});

describe('the card an event of a board\'s music is', () => {
    it('every card of every set is found again from what it sounds', () => {
        for (const set of RESOURCE_SETS) {
            const cards: BoardCard[] = set.cards.map((c) => (set.timing === 'held' ? [c.id, 2] : [c.id]));
            const board = compileBoard({
                title: 'All of them', area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, tempo: 100, instrument: 'claves',
                pages: [{ width: 794, height: 1123, tiles: cards.map(([card, beats], i) => ({ x: (i % 4) * 180, y: Math.floor(i / 4) * 180, width: 150, height: 150, picture: card, card, ...(beats ? { beats } : {}) })) }],
            }).project.resources![0];
            // ("ta" and "beet" sound the same: each is found in its own set.)
            expect(board.definition.events.map((e) => cardOfEvent(set, e)), set.id).toEqual(set.cards.map((c) => c.id));
        }
    });

    it('a rest is the Shh of the fruit characters, and no card of any other set', () => {
        const rest = { id: 'card-1', beats: 1, onsets: [] }, silent = { id: 'card-1', degree: null, octave: 0, beats: 1 };
        expect(Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, cardOfEvent(s, s.timing === 'held' ? silent : rest) ?? null])))
            .toEqual({ rhythm: 'shh', syllables: null, pitch: null, handsigns: null, notation: null, pitches: null });
        expect(CARD_BEATS.shh).toEqual([]);
    });
});

/** The drum repeating, the tune once, the bells from bar 2, quiet, moved to the key of G; and a copy of the bells. */
const BAND = frozen((() => {
    let arr = pieceOf([DRUM, 'drum.json'], [TUNE, 'tune.json'], [BELLS, 'bells.json']);
    arr = done(setWhenShorter(arr, 'part-1', 'ostinato'));
    arr = done(setTimes(arr, 'part-1', 3));
    arr = done(renamePart(arr, 'part-3', 'Bells of group two'));
    arr = done(setEntry(arr, 'part-3', 4));
    arr = done(setLoudness(arr, 'part-3', 'quiet'));
    arr = done(setTonic(arr, 'part-3', 67));
    return done(duplicatePart(arr, 'part-3'));
})());
const withCards = (p: Part, cards: readonly BoardCard[], over: Parameters<typeof cardBoard>[3] = {}): BoardResource => {
    const board = boardFor(p);
    return cardBoard('changed.json', board.set, cards, {
        title: board.definition.title, tempo: board.definition.tempo, countIn: board.definition.countIn,
        ...(board.sound.instrument ? { instrument: board.sound.instrument } : { sound: board.sound.sound }),
        ...(board.set === 'pitch' || board.set === 'handsigns' ? { tonic: (board.definition as PitchDefinition).tonic } : {}), ...over,
    }).music;
};

describe('the piece brought up to date with a part changed where it was made', () => {
    it('the part has the board\'s music, and keeps what is the piece\'s own of it', () => {
        const revised = withCards(part(BAND, 'part-3'), [['mi', 1], ['re', 1], ['do', 2]], { sound: 'bell' });
        const edit = updatePart(BAND, 'part-3', revised, '2026-12-28T22:00:00.000Z');
        const next = part(done(edit), 'part-3'), was = part(BAND, 'part-3');
        expect(next.music.definition).toEqual(revised.definition);
        expect(next).toMatchObject({ id: 'part-3', name: 'Bells of group two', entry: { at: 4, whenShorter: 'once' }, shown: { as: 'cards', set: 'pitch' }, tonic: 67 });
        // As quiet as it was, on what its board is played on now.
        expect(next.sound).toEqual({ ...was.sound, voice: 'bell' });
        // Where it came from is the revised board, by its digest, with no file: the file it was first brought from is not this.
        expect(next.from).toEqual({ set: 'pitch', title: 'Two bells', digest: digestOf(revised), on: '2026-12-28T22:00:00.000Z' });
        expect(noteOf(edit)).toBeUndefined();
    });

    it('no other part is changed, a copy of this one among them, nor anything of the piece', () => {
        const next = done(updatePart(BAND, 'part-3', withCards(part(BAND, 'part-3'), [['mi', 4]])));
        expect(next.parts.map((p) => p.id)).toEqual(BAND.parts.map((p) => p.id));
        for (const p of BAND.parts) if (p.id !== 'part-3') expect(part(next, p.id)).toBe(p);
        expect({ ...next, parts: [] }).toEqual({ ...BAND, parts: [] });
        // The copy has the music it was copied with.
        expect(part(next, 'part-4').music).toEqual(part(BAND, 'part-3').music);
    });

    it('how often it repeats is kept, for the length it has now', () => {
        const edit = updatePart(BAND, 'part-1', withCards(part(BAND, 'part-1'), [['ta'], ['ta-di']]));
        expect(part(done(edit), 'part-1').entry).toEqual({ at: 0, whenShorter: 'ostinato', times: 3 });
        expect(noteOf(edit)).toBeUndefined();
    });

    it('a board sent back as it came changes nothing', () => {
        for (const id of ['part-1', 'part-2', 'part-3']) expect(updatePart(BAND, id, madeAgain(boardFor(part(BAND, id))), WHEN), id).toEqual({ ok: true, arr: BAND });
        expect(done(updatePart(BAND, 'part-3', boardFor(part(BAND, 'part-3'))))).toBe(BAND);
    });

    it('a tempo, count-in or steady beat chosen on the board does not reach the piece, which has its own of each, and that is said', () => {
        const board = boardFor(part(BAND, 'part-3'));
        const sent = (over: Partial<PitchDefinition>, beat = true) => updatePart(BAND, 'part-3', { ...board, definition: { ...(board.definition as PitchDefinition), ...over }, sound: { ...board.sound, beat } });
        const { tempo, countIn } = board.definition;
        const cases = [
            [sent({}, false), 'The piece keeps its own steady beat.'],
            [sent({ tempo: tempo + 20 }), 'The piece keeps its own tempo.'],
            [sent({ countIn: countIn + 1 }, false), 'The piece keeps its own count-in and steady beat.'],
            [sent({ tempo: tempo + 20, countIn: countIn + 1 }, false), 'The piece keeps its own tempo, count-in and steady beat.'],
        ] as const;
        for (const [edit, says] of cases) {
            expect(noteOf(edit)).toBe(says);
            expect({ ...done(edit), parts: [] }).toEqual({ ...BAND, parts: [] });
        }
        // The steady beat alone is nothing of the part's: it is as it was, and there is no step.
        expect(done(cases[0][0])).toBe(BAND);
    });

    it('a tune on the stave is shown with the colours and names its board has now; shown another way, it stays so', () => {
        const tune = tuneOf(boardFor(part(BAND, 'part-2')).definition as PitchDefinition, { colours: false, names: true })!;
        const revised = staveMusicOf(tune, { title: 'Tune', tempo: 80, sound: 'bell' });
        expect(part(done(updatePart(BAND, 'part-2', revised)), 'part-2').shown).toEqual({ as: 'stave', colours: false, names: true });
        const asBells = done(setShown(BAND, 'part-2', { as: 'cards', set: 'syllables' }));
        expect(part(done(updatePart(asBells, 'part-2', revised)), 'part-2').shown).toEqual({ as: 'cards', set: 'syllables' });
    });

    it('what it is played on, and its colours and names, go into the piece only where they were chosen on the board: each by itself', () => {
        // `before` is the board as its page had it until then. Bells on a xylophone, given an organ in the piece since.
        const before = boardFor(part(BAND, 'part-3')), arr = done(setVoice(BAND, 'part-3', 'organ'));
        const changed = withCards(part(BAND, 'part-3'), [['mi', 4]]);
        expect(before.sound.sound).toBe('xylophone');
        expect(changed.sound.sound).toBe('xylophone');
        const voiceOf = (edit: Edit): string => part(done(edit), 'part-3').sound.voice;
        expect(voiceOf(updatePart(arr, 'part-3', changed, WHEN, before))).toBe('organ');
        expect(voiceOf(updatePart(arr, 'part-3', { ...changed, sound: { ...changed.sound, sound: 'bell' } }, WHEN, before))).toBe('bell');
        // With nothing said of what it was before, the board's own is taken: it may have been chosen there.
        expect(voiceOf(updatePart(arr, 'part-3', changed, WHEN))).toBe('xylophone');
        // Sent back as it was before, it takes nothing back that was chosen in the piece: there is no step.
        expect(done(updatePart(arr, 'part-3', before, WHEN, before))).toBe(arr);

        // The tune came with its colours and without its names; in the piece it has been given both.
        const tune = part(BAND, 'part-2'), its = boardFor(tune), both = done(setShown(BAND, 'part-2', { as: 'stave', colours: true, names: true }));
        expect(tune.shown).toEqual({ as: 'stave', colours: true, names: false });
        const made = (look: { colours: boolean; names: boolean }): BoardResource => staveMusicOf(tuneOf(its.definition as PitchDefinition, look)!, { title: 'As it is now', tempo: 80, sound: 'bell' });
        const shownBy = (edit: Edit) => part(done(edit), 'part-2').shown;
        expect(shownBy(updatePart(both, 'part-2', made({ colours: true, names: false }), WHEN, its))).toEqual({ as: 'stave', colours: true, names: true });
        // Its colours taken off on the board: they go, and the names that the piece gave it stay.
        expect(shownBy(updatePart(both, 'part-2', made({ colours: false, names: false }), WHEN, its))).toEqual({ as: 'stave', colours: false, names: true });
        expect(shownBy(updatePart(both, 'part-2', made({ colours: true, names: false }), WHEN))).toEqual({ as: 'stave', colours: true, names: false });
        // Its colours taken off in the piece stay off, where the board has them as it had: they were not chosen there.
        const plain = done(setShown(BAND, 'part-2', { as: 'stave', colours: false, names: false }));
        expect(shownBy(updatePart(plain, 'part-2', made({ colours: true, names: false }), WHEN, its))).toEqual({ as: 'stave', colours: false, names: false });
        expect(shownBy(updatePart(plain, 'part-2', made({ colours: true, names: true }), WHEN, its))).toEqual({ as: 'stave', colours: false, names: true });
    });

    it('a rhythm on its line stays there with its new music, and one its teacher put in cards stays in them', () => {
        const arr = pieceOf([DRUM, 'drum.json']);
        expect(part(arr, 'part-1').shown).toEqual({ as: 'line' });
        const revised = cardBoard('drum.json', 'syllables', [['ta-ka-di-mi'], ['ta-mi'], ['ta-a']], { instrument: 'drum' }).music;
        for (const shown of [{ as: 'line' }, { as: 'cards', set: 'syllables' }] as const) {
            const edit = updatePart(done(setShown(arr, 'part-1', shown)), 'part-1', revised);
            expect(part(done(edit), 'part-1').shown).toEqual(shown);
            expect(laneOf(done(edit), part(done(edit), 'part-1')).ok).toBe(true);
        }
    });

    it('where the new music has no cards for the way it was shown, it is shown as its board shows it, and that is said', () => {
        // Written note cards go from middle C to the C above, with no sharps: a tune with an F sharp has none for it.
        const arr = done(setShown(pieceOf([SCALE, 'scale.json']), 'part-1', { as: 'cards', set: 'pitches' }));
        const edit = updatePart(arr, 'part-1', TUNE);
        expect(part(done(edit), 'part-1').shown).toEqual({ as: 'stave', colours: true, names: false });
        expect(noteOf(edit)).toBe('It cannot be shown as written note cards now, so it is shown as its board shows it.');
        expect(laneOf(done(edit), part(done(edit), 'part-1')).ok).toBe(true);
        // A tune they do have cards for is shown with them still, and nothing is said.
        const plain = updatePart(arr, 'part-1', SCALE_LOW);
        expect(part(done(plain), 'part-1').shown).toEqual({ as: 'cards', set: 'pitches' });
        expect(noteOf(plain)).toBeUndefined();
    });

    it('the key the piece put it in stays while the board\'s own key is what it was, and goes with a key chosen on the board', () => {
        const same = updatePart(BAND, 'part-3', withCards(part(BAND, 'part-3'), [['mi', 4]]));
        expect(part(done(same), 'part-3').tonic).toBe(67);
        const chosen = updatePart(BAND, 'part-3', withCards(part(BAND, 'part-3'), [['mi', 4]], { tonic: 64 }));
        expect(part(done(chosen), 'part-3')).not.toHaveProperty('tonic');
        expect(noteOf(chosen)).toBe('It sounds where its board has it: in E.');
        // The very key the piece had put it in, chosen on the board: it is there of itself, and no longer the piece's doing.
        const inF = done(setTonic(BAND, 'part-3', 65));
        expect(part(inF, 'part-3').tonic).toBe(65);
        const there = part(done(updatePart(inF, 'part-3', withCards(part(BAND, 'part-3'), [['do', 2], ['sol', 2]], { tonic: 65 }))), 'part-3');
        expect(there.music.definition).toMatchObject({ tonic: 65 });
        expect(there).not.toHaveProperty('tonic');
    });

    it('it goes back to its board\'s own key where the new tune cannot be shown in the one the piece had moved it to, and that is said', () => {
        // The stave here has eight notes, C to high C: a tune that uses its lowest in C has nowhere to go in G below it.
        let arr = done(addPart(pieceOf([RELEASE, 'g.json']), SCALE_HIGH, { file: 'high.json' }));
        arr = done(setTonic(arr, 'part-2', 55));
        const edit = updatePart(arr, 'part-2', SCALE);
        const next = part(done(edit), 'part-2');
        expect(next).not.toHaveProperty('tonic');
        expect(noteOf(edit)).toBe('It cannot be shown on the stave from G now, so it sounds where its board has it: in C major.');
        expect(laneOf(done(edit), next).ok).toBe(true);
    });

    it('a tune written in another time gives it to the piece, and still comes in on the bar it came in on', () => {
        let arr = done(addPart(pieceOf([DRUM, 'drum.json']), SCALE, { file: 'scale.json' }));
        arr = done(setEntry(arr, 'part-2', 8));
        const edit = updatePart(arr, 'part-2', WALTZ);
        expect(done(edit).time).toBe(3);
        expect(part(done(edit), 'part-2').entry).toEqual({ at: 6, whenShorter: 'once' });
        expect(noteOf(edit)).toBe('The piece is now in 3 beats in a bar, as "scale" is written. It still comes in on bar 3.');
        // From the first bar there is nothing to say of where it comes in.
        const first = updatePart(done(setEntry(arr, 'part-2', 0)), 'part-2', WALTZ);
        expect(noteOf(first)).toBe('The piece is now in 3 beats in a bar, as "scale" is written.');
    });

    it('that is refused while another part is written in the time the piece has, in both parts\' names, with nothing changed', () => {
        const arr = frozen(done(addPart(pieceOf([TUNE, 'tune.json']), SCALE, { file: 'scale.json' })));
        expect(whyNot(updatePart(arr, 'part-2', WALTZ))).toBe('"scale" is written in 3 beats in a bar now, and "tune" in 4 beats in a bar. The parts of a piece share its time, so the piece has not been changed.');
    });

    it('a part longer than the ending that was said moves the ending out, and says so; the ending stays said', () => {
        const arr = done(setEnds(pieceOf([SCALE, 'scale.json'], [DRUM, 'drum.json']), 8));
        const long = staveBoard('long.json', tuneOfSteps([[-2, 4], [-1, 4], [0, 4]])).music;
        const edit = updatePart(arr, 'part-1', long);
        expect(done(edit).ends).toBe(12);
        expect(noteOf(edit)).toBe('The piece now ends after bar 3, so that every part has finished.');
        // No longer than that: the ending the teacher chose is still the one the piece has.
        const two = staveBoard('two.json', tuneOfSteps([[-2, 4], [-1, 4]])).music;
        expect(done(updatePart(arr, 'part-1', two)).ends).toBe(8);
    });

    it('a part shorter than it was does not leave one that repeats coming in after the piece has ended', () => {
        let arr = pieceOf([TUNE, 'tune.json'], [DRUM, 'drum.json']);
        arr = done(setEntry(arr, 'part-2', 4));
        arr = done(setWhenShorter(arr, 'part-2', 'ostinato'));
        const edit = updatePart(arr, 'part-1', SCALE);
        expect(done(edit).ends).toBe(8);
        expect(noteOf(edit)).toContain('The piece still ends after bar 2, as "drum" comes in on bar 2, beat 1.');
    });

    it('what it cannot be is refused in words, and nothing is changed: a part that has gone, another kind of board, music no piece holds', () => {
        expect(whyNot(updatePart(BAND, 'part-9', DRUM))).toBe('That part is not in the piece any more.');
        expect(whyNot(updatePart(BAND, 'part-1', FRUIT))).toBe('That board is not of the kind "drum" was made as. Add it as a part of its own instead.');
        expect(whyNot(updatePart(BAND, 'part-2', OLD_STAVE))).toContain('is not of the kind "tune" was made as');
        expect(whyNot(updatePart(BAND, 'part-1', { ...DRUM, set: 'nothing-known' }))).not.toBe('');
        // Longer than a piece may be: 64 cards of four beats, repeated.
        const many = withCards(part(BAND, 'part-1'), Array.from({ length: 64 }, () => ['ta-a-a-a'] as BoardCard));
        expect(whyNot(updatePart(BAND, 'part-1', many))).toContain('longer than 5 minutes');
    });
});
