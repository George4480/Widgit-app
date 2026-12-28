// Rehearsing a piece (Ensemble, stage 2): what the model and the steps hold of it, with no page.
//
//  - a part that repeats a number of times, and then has finished;
//  - an ending a teacher says, which is the one way a piece whose every part repeats has an end;
//  - the count-in, and the steady beat under the parts, which are not the parts' sounds;
//  - what plays a part, and how loud, as a few words;
//  - a tune's tonic put somewhere else for this piece, only when a teacher says so, with its own music left as it was;
//  - what is heard at a rehearsal: every part, one alone, or the others without it;
//  - playing the piece from a beat, with nothing struck again.
//
// The piece these run on is the example the Ensemble page offers (src/teach/arrangement-demo.ts): a drum that repeats,
// a tune in G with a note held over the bar line, bells with do on C that come in on beat five, and fruit that finish
// after beat four. Eight beats in two bars of four, at 80, counted in for a bar.
import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, mixHits, type Hit } from '../../src/audio/synth';
import {
    ARRANGEMENT_LIMITS, countedAs, endsBy, findingsOf, lengthOf, levelsOf, musicAsPlayed, passesOf, placedEvents, placementOf, scheduleOf, stateAt, tonicOf, validateArrangement,
    type Arrangement, type Part,
} from '../../src/music/arrangement';
import { midiOf, type PitchDefinition } from '../../src/music/pitch';
import type { StaveTune } from '../../src/notation/stave-board';
import { RISE_SECONDS, laneOf, lanesOfPiece, mixOf, playFrom, playOn, soundOf } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import {
    LOUDNESS, addPart, beatSaid, countInChoices, endChoices, endSaid, loudnessOf, movePart, placementWords, removePart, setBeat, setCountIn, setEnds, setEntry, setLoudness, setShown,
    doOn, setTime, setTimes, setTonic, setVoice, setWhenShorter, timesChoices, tonalProposals, tonalSaid, tonicChoices, tonicLabel, voiceChoices, type Edit, type Loudness,
} from '../../src/teach/arrangement-edit';
import { pitchHitsOf } from '../../src/teach/compile-pitch';
import { INSTRUMENTS } from '../../src/teach/instruments';
import { PITCH_SOUNDS } from '../../src/teach/pitch-sounds';
import { cardBoard } from '../e2e/support/boards';

const done = (edit: Edit | null): Arrangement => {
    if (edit === null) throw new Error('the piece has no parts left');
    if (edit.ok === false) throw new Error(edit.why);
    return edit.arr;
};
const whyNot = (edit: Edit | null): string => {
    if (edit === null || edit.ok !== false) throw new Error('the step was done');
    return edit.why;
};
const noteOf = (edit: Edit): string | undefined => (edit.ok === true ? edit.note : undefined);
/** Frozen all the way down: a step that changed what it was given would throw. */
function frozen<T>(value: T): T {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const v of Object.values(value)) frozen(v);
    }
    return value;
}
const part = (arr: Arrangement, id: string): Part => arr.parts.find((p) => p.id === id)!;
const at = (hits: readonly Hit[]) => hits.map((h) => h.at);
/** How far apart two sounds are at their furthest. */
const apart = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
    let most = Math.abs(a.length - b.length) > 0 ? Infinity : 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) most = Math.max(most, Math.abs(a[i] - b[i]));
    return most;
};
const problemsOf = (raw: unknown): string[] => validateArrangement(raw).map((p) => `${p.path} ${p.message}`);

const EXAMPLE = frozen(demoArrangement());
const [DRUM, TUNE, BELLS, FRUIT] = ['part-1', 'part-2', 'part-3', 'part-4'];
/** A beat at 80: three quarters of a second. */
const BEAT = 0.75;

/** Boards of cards alone, with no bars: six beats of syllables, three beats, and one. */
const LONG = cardBoard('long.json', 'syllables', [['ta'], ['ta-di'], ['ta-a'], ['ta'], ['ta'], ['ta-a']], { title: 'My Syllable board' }).music;
const THREE = cardBoard('three.json', 'syllables', [['ta'], ['ta-di'], ['ta']], { title: 'My Syllable board' }).music;
const ONE = cardBoard('one.json', 'syllables', [['ta']], { title: 'My Syllable board' }).music;
const NOTES = cardBoard('notes.json', 'pitches', [['pitch-c4', 1], ['pitch-e4', 1], ['pitch-g4', 2]], { title: 'My Pitch card board' }).music;
const FREE = frozen(done(addPart(done(addPart(done(addPart(null, LONG, { file: 'long.json' })), THREE, { file: 'three.json' })), ONE, { file: 'one.json' })));

describe('the example is what these tests take it to be', () => {
    it('four parts, eight beats in two bars of four, at 80, counted in for a bar, with the steady beat', () => {
        expect(EXAMPLE.parts.map((p) => [p.id, p.name, p.music.kind, p.entry.at, p.entry.whenShorter])).toEqual([
            [DRUM, 'Drum', 'rhythm', 0, 'ostinato'], [TUNE, 'Tune', 'pitch', 0, 'once'], [BELLS, 'Bells', 'pitch', 4, 'once'], [FRUIT, 'Fruit', 'rhythm', 0, 'once'],
        ]);
        expect([EXAMPLE.tempo, EXAMPLE.countIn, EXAMPLE.time, EXAMPLE.beat, EXAMPLE.ends, lengthOf(EXAMPLE)]).toEqual([80, 4, 4, true, undefined, 8]);
        expect([tonicOf(part(EXAMPLE, TUNE)), tonicOf(part(EXAMPLE, BELLS))]).toEqual([55, 60]);
        expect(lengthOf(FREE)).toBe(8);
        expect(FREE.time).toBeNull();
    });
});

describe('a part that repeats a number of times', () => {
    const three = frozen(done(setTimes(EXAMPLE, DRUM, 3)));

    it('how many times a part\'s music is played, and where it ends by itself', () => {
        expect(EXAMPLE.parts.map(passesOf)).toEqual([Infinity, 1, 1, 1]);
        expect(EXAMPLE.parts.map(endsBy)).toEqual([null, 8, 8, 4]);
        expect([passesOf(part(three, DRUM)), endsBy(part(three, DRUM))]).toEqual([3, 12]);
        // A part that rests to the end is played once, and its own music ends where it did.
        const resting = part(done(setWhenShorter(EXAMPLE, FRUIT, 'silent')), FRUIT);
        expect([passesOf(resting), endsBy(resting)]).toEqual([1, 4]);
    });

    it('three times four beats is twelve: a set number of times is a length of its own, and the piece is as long', () => {
        expect(part(three, DRUM).entry).toEqual({ at: 0, whenShorter: 'ostinato', times: 3 });
        expect(validateArrangement(three)).toEqual([]);
        expect(lengthOf(three)).toBe(12);
        expect(placementOf(three, part(three, DRUM))).toEqual({ from: 0, to: 12, repeats: [4, 8] });
        // Its three cards, three times and not a fourth: each time through numbered, the last ending on beat twelve.
        const placed = placedEvents(three, part(three, DRUM));
        expect(placed.map((e) => e.pass)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
        expect(placed[placed.length - 1].at + placed[placed.length - 1].beats).toBe(12);
        // The tune has finished after beat eight; the drum plays on to the end, and then it has finished too.
        expect([7, 8, 11].map((b) => stateAt(three, part(three, TUNE), b))).toEqual(['playing', 'ended', 'ended']);
        expect([11, 12].map((b) => stateAt(three, part(three, DRUM), b))).toEqual(['playing', 'ended']);
        // It is drawn to where it ends: its lane is twelve beats.
        expect(lanesOfPiece(three, 12).lanes[0].placement).toEqual({ from: 0, to: 12, repeats: [4, 8] });
    });

    it('is heard that many times and no more, each time as the first', () => {
        const twice = soundOf(EXAMPLE, { only: DRUM }).sounds, thrice = soundOf(three, { only: DRUM }).sounds;
        const once = twice.length / 2;
        expect(thrice).toHaveLength(once * 3);
        // Each time through is the first, four beats later.
        for (let i = once; i < thrice.length; i++) expect(thrice[i].at).toBeCloseTo(thrice[i - once].at + 4 * BEAT, 9);
        // The steady beat goes on under it to the end: four counted in, and twelve.
        expect(scheduleOf(three).clicks).toHaveLength(16);
    });

    it('a number of times that is shorter than the piece: the part has finished after it, and the piece is no longer', () => {
        // The fruit, four beats, twice: beats one to eight of a piece of eight.
        const fruit = done(setTimes(done(setWhenShorter(EXAMPLE, FRUIT, 'ostinato')), FRUIT, 2));
        expect(lengthOf(fruit)).toBe(8);
        expect(placementOf(fruit, part(fruit, FRUIT))).toEqual({ from: 0, to: 8, repeats: [4] });
        // Twice from beat five would be beats five to twelve: the piece is that much longer.
        const later = done(setEntry(fruit, FRUIT, 4));
        expect(lengthOf(later)).toBe(12);
        expect([11, 12].map((b) => stateAt(later, part(later, FRUIT), b))).toEqual(['playing', 'ended']);
    });

    it('twice, in a piece that goes on after it: the part has finished after its second time, and is not placed, drawn or heard again', () => {
        // The drum twice, in a piece a teacher says ends after bar four.
        const two = done(setTimes(done(setEnds(EXAMPLE, 16)), DRUM, 2));
        expect(lengthOf(two)).toBe(16);
        expect(placementOf(two, part(two, DRUM))).toEqual({ from: 0, to: 8, repeats: [4] });
        expect(placedEvents(two, part(two, DRUM)).map((e) => e.pass)).toEqual([0, 0, 0, 1, 1, 1]);
        expect([7, 8, 15].map((b) => stateAt(two, part(two, DRUM), b))).toEqual(['playing', 'ended', 'ended']);
        expect(lanesOfPiece(two, 16).lanes[0].placement).toEqual({ from: 0, to: 8, repeats: [4] });
        expect(soundOf(two, { only: DRUM }).sounds).toHaveLength(soundOf(EXAMPLE, { only: DRUM }).sounds.length);
        expect(placementWords(two, part(two, DRUM))).toBe('Repeats: played twice, from bar 1, beat 1 to bar 2, beat 4 (8 beats).');
        // The model does not take an ending before such a part has finished: three times is twelve beats.
        expect(problemsOf({ ...three, ends: 8 })).toEqual(['ends is 8 beats, and the parts that end by themselves take 12 beats: a piece does not end before they have.']);
    });

    it('the choices are until the piece ends, or twice to eight times; a number it already has is among them', () => {
        expect(timesChoices(part(EXAMPLE, DRUM))).toEqual([
            { value: 0, label: 'Until the end' }, { value: 2, label: '2 times' }, { value: 3, label: '3 times' }, { value: 4, label: '4 times' },
            { value: 5, label: '5 times' }, { value: 6, label: '6 times' }, { value: 7, label: '7 times' }, { value: 8, label: '8 times' },
        ]);
        const twelve = part(done(setTimes(EXAMPLE, DRUM, 12)), DRUM);
        expect(timesChoices(twelve)).toHaveLength(9);
        expect(timesChoices(twelve)[8]).toEqual({ value: 12, label: '12 times' });
    });

    it('is for a part that repeats, twice or more', () => {
        expect(whyNot(setTimes(EXAMPLE, BELLS, 3))).toBe('"Bells" does not repeat. Choose "Repeat" for it first.');
        for (const n of [1, 0, -2, 2.5, ARRANGEMENT_LIMITS.times.max + 1]) expect(whyNot(setTimes(EXAMPLE, DRUM, n)), String(n)).toBe('A part that repeats is played twice or more, or until the piece ends.');
        expect(whyNot(setTimes(EXAMPLE, 'no-such-part', 2))).toMatch(/part/);
    });

    it('until the piece ends again: the number is taken away, and with it the length it gave', () => {
        const back = done(setTimes(three, DRUM, null));
        expect(part(back, DRUM).entry).toEqual({ at: 0, whenShorter: 'ostinato' });
        expect('times' in part(back, DRUM).entry).toBe(false);
        expect(lengthOf(back)).toBe(8);
    });

    it('a part set to play once, or to rest, keeps no number of times', () => {
        expect(part(done(setWhenShorter(three, DRUM, 'once')), DRUM).entry).toEqual({ at: 0, whenShorter: 'once' });
        expect(part(done(setWhenShorter(three, DRUM, 'silent')), DRUM).entry).toEqual({ at: 0, whenShorter: 'silent' });
    });

    it('the model takes a number of times only from a part that repeats, and only two or more', () => {
        const withEntry = (entry: object) => problemsOf({ ...EXAMPLE, parts: EXAMPLE.parts.map((p, i) => (i === 0 ? { ...p, entry } : p)) });
        expect(withEntry({ at: 0, whenShorter: 'once', times: 2 })).toEqual(['parts[0].entry.times is for a part that repeats ("ostinato"): how many times its music is played.']);
        expect(withEntry({ at: 0, whenShorter: 'silent', times: 2 })).toHaveLength(1);
        expect(withEntry({ at: 0, whenShorter: 'ostinato', times: 1 })).toEqual([`parts[0].entry.times must be a whole number of times from 2 to ${ARRANGEMENT_LIMITS.times.max}, or left out for a part that repeats for as long as the piece lasts.`]);
        expect(withEntry({ at: 0, whenShorter: 'ostinato', times: 2.5 })).toHaveLength(1);
        expect(withEntry({ at: 0, whenShorter: 'ostinato', times: '3' })).toHaveLength(1);
        expect(withEntry({ at: 0, whenShorter: 'ostinato', times: 2 })).toEqual([]);
    });

    it('a piece whose only part repeats a number of times ends when it has: nothing else need say where', () => {
        // One board, set to repeat: every part repeats, so the piece keeps its four beats as an ending that is said.
        const alone = done(setWhenShorter(done(addPart(null, THREE, { file: 'three.json' })), 'part-1', 'ostinato'));
        expect([alone.ends, lengthOf(alone)]).toEqual([3, 3]);
        // Played twice, it is six beats: the ending that was said moves out with it, and says so.
        const twice = setTimes(alone, 'part-1', 2);
        expect(noteOf(twice)).toBe('The piece now ends after beat 6, so that every part has finished.');
        // The part ends by itself now, and the ending that was said would say no more than it does: it is no longer said.
        expect([done(twice).ends, lengthOf(done(twice))]).toEqual([undefined, 6]);
        // With no ending said at all, the number of times is what ends it.
        const plain = { ...done(twice) } as { ends?: number };
        expect(validateArrangement(plain)).toEqual([]);
        expect(lengthOf(plain as Arrangement)).toBe(6);
    });
});

describe('where a part lies in the piece, in a sentence', () => {
    it('a beat is said as a teacher counts it: a bar and a beat of it, or a beat where the piece has no bars', () => {
        expect([0, 3, 4, 7, 8].map((b) => beatSaid(EXAMPLE, b))).toEqual(['bar 1, beat 1', 'bar 1, beat 4', 'bar 2, beat 1', 'bar 2, beat 4', 'bar 3, beat 1']);
        expect([0, 4].map((b) => beatSaid({ time: 3 }, b))).toEqual(['bar 1, beat 1', 'bar 2, beat 2']);
        expect([0, 4].map((b) => beatSaid(FREE, b))).toEqual(['beat 1', 'beat 5']);
        expect([endSaid(EXAMPLE, 8), endSaid(EXAMPLE, 12), endSaid({ time: 3 }, 6), endSaid(FREE, 8)]).toEqual(['after bar 2', 'after bar 3', 'after bar 2', 'after beat 8']);
    });

    it('played once; repeating to the end; a number of times; resting to the end', () => {
        expect(EXAMPLE.parts.map((p) => placementWords(EXAMPLE, p))).toEqual([
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 2, beat 4 (8 beats).',
            'Played once, from bar 1, beat 1 to bar 2, beat 4.',
            'Played once, from bar 2, beat 1 to bar 2, beat 4.',
            'Played once, from bar 1, beat 1 to bar 1, beat 4.',
        ]);
        const three = done(setTimes(EXAMPLE, DRUM, 3));
        expect(placementWords(three, part(three, DRUM))).toBe('Repeats: played 3 times, from bar 1, beat 1 to bar 3, beat 4 (12 beats).');
        const resting = done(setWhenShorter(EXAMPLE, FRUIT, 'silent'));
        expect(placementWords(resting, part(resting, FRUIT))).toBe('Played once, from bar 1, beat 1 to bar 1, beat 4, then rests to the end.');
    });

    it('a part set to rest to the end whose music fills the piece has no rest to speak of', () => {
        const filled = done(setWhenShorter(EXAMPLE, TUNE, 'silent'));
        expect(placementWords(filled, part(filled, TUNE))).toBe('Played once, from bar 1, beat 1 to bar 2, beat 4.');
    });

    it('a repeat the piece cuts short says how much of it is played', () => {
        // The drum's four beats from beat seven of eight: two beats of it.
        const late = done(setEntry(EXAMPLE, DRUM, 6));
        expect(placementWords(late, part(late, DRUM))).toBe('Repeats until the piece ends: played 2 beats of it, from bar 2, beat 3 to bar 2, beat 4 (2 beats).');
        // Three beats repeating through eight: twice, and two beats more.
        const odd = done(setWhenShorter(FREE, 'part-2', 'ostinato'));
        expect(placementWords(odd, part(odd, 'part-2'))).toBe('Repeats until the piece ends: played twice and 2 beats more, from beat 1 to beat 8 (8 beats).');
    });

    it('with no bars, in beats; and one beat is "on" a beat', () => {
        expect(FREE.parts.map((p) => placementWords(FREE, p))).toEqual(['Played once, from beat 1 to beat 8.', 'Played once, from beat 1 to beat 3.', 'Played once, on beat 1.']);
    });
});

describe('where the piece ends', () => {
    const long = frozen(done(setEnds(EXAMPLE, 16)));

    it('when its parts have finished, unless a teacher says: then it is as long as that, and what repeats goes on to it', () => {
        expect(endChoices(EXAMPLE).slice(0, 3)).toEqual([{ value: 0, label: 'When its parts have finished' }, { value: 12, label: 'After bar 3' }, { value: 16, label: 'After bar 4' }]);
        // Sixteen bars on are offered, and no ending before the parts have finished.
        expect(endChoices(EXAMPLE)).toHaveLength(17);
        expect(endChoices(EXAMPLE).every((c) => c.value === 0 || c.value > 8)).toBe(true);
        expect(long.ends).toBe(16);
        expect(validateArrangement(long)).toEqual([]);
        expect(lengthOf(long)).toBe(16);
        // The drum repeats to the new end: four times through. The tune has finished after beat eight, and is not played again.
        expect(placementOf(long, part(long, DRUM))).toEqual({ from: 0, to: 16, repeats: [4, 8, 12] });
        expect(placementOf(long, part(long, TUNE))).toEqual({ from: 0, to: 8, repeats: [] });
        expect([7, 8, 15].map((b) => stateAt(long, part(long, TUNE), b))).toEqual(['playing', 'ended', 'ended']);
        expect(at(soundOf(long, { only: TUNE }).sounds)).toEqual(at(soundOf(EXAMPLE, { only: TUNE }).sounds));
        expect(soundOf(long, { only: DRUM }).sounds).toHaveLength(soundOf(EXAMPLE, { only: DRUM }).sounds.length * 2);
        // The beat goes on under it: four counted in, and sixteen.
        expect(scheduleOf(long).clicks).toHaveLength(20);
        // The ending it has is among the choices, and is the one chosen.
        expect(endChoices(long).filter((c) => c.value === 16)).toEqual([{ value: 16, label: 'After bar 4' }]);
    });

    it('never before a part that ends by itself has: nothing is cut off, and the parts in the way are named', () => {
        expect(whyNot(setEnds(EXAMPLE, 4))).toBe('"Tune" and "Bells" would not have finished by then. The piece can end after bar 2 or later: nothing is cut off.');
        expect(whyNot(setEnds(EXAMPLE, 6))).toBe('A piece with 4 beats in a bar ends at the end of a bar.');
        for (const n of [0, -4, 2.5, ARRANGEMENT_LIMITS.beats.max + 1]) expect(whyNot(setEnds(EXAMPLE, n)), String(n)).toBe('A piece ends after a whole number of beats.');
        // The model holds the same line, whoever writes the piece.
        expect(problemsOf({ ...EXAMPLE, ends: 4 })).toEqual(['ends is 4 beats, and the parts that end by themselves take 8 beats: a piece does not end before they have.']);
        expect(problemsOf({ ...EXAMPLE, ends: 10 })).toEqual(['ends is 10 beats, which is not a whole number of bars of 4: a piece in bars ends at the end of a bar.']);
        expect(problemsOf({ ...EXAMPLE, ends: 0 })).toEqual([`ends must be a whole number of beats from 1 to ${ARRANGEMENT_LIMITS.beats.max}, or left out for a piece that ends when its parts do.`]);
        expect(problemsOf({ ...EXAMPLE, ends: '8' })).toHaveLength(1);
        expect(problemsOf({ ...EXAMPLE, ends: 8 })).toEqual([]);
    });

    it('back to when its parts have finished: the ending said is taken away', () => {
        const back = done(setEnds(long, null));
        expect('ends' in back).toBe(false);
        expect(lengthOf(back)).toBe(8);
    });

    it('an ending that was said moves out, and says so, where a part brought in later would not have finished by it', () => {
        const twelve = done(setEnds(EXAMPLE, 12));
        const later = setEntry(twelve, BELLS, 12);
        expect(noteOf(later)).toBe('The piece now ends after bar 4, so that every part has finished.');
        expect(done(later).ends).toBe(16);
        // Brought in where they still finish in time, the ending stays where it was said, and nothing is said.
        const fits = setEntry(twelve, BELLS, 8);
        expect(noteOf(fits)).toBeUndefined();
        expect(done(fits).ends).toBe(12);
    });

    it('every part may repeat: the piece keeps the length it had, as an ending that is said, and can only be given another', () => {
        let all = done(setWhenShorter(EXAMPLE, TUNE, 'ostinato'));
        all = done(setWhenShorter(all, FRUIT, 'ostinato'));
        const last = setWhenShorter(all, BELLS, 'ostinato');
        expect(noteOf(last)).toBe('Every part repeats now, so the piece still ends after bar 2. You can change that under "The piece ends".');
        const every = done(last);
        expect(every.parts.map((p) => p.entry.whenShorter)).toEqual(['ostinato', 'ostinato', 'ostinato', 'ostinato']);
        expect([every.ends, lengthOf(every)]).toEqual([8, 8]);
        expect(validateArrangement(every)).toEqual([]);
        // There is no part to finish: that choice is not offered, and is refused.
        expect(endChoices(every).slice(0, 2)).toEqual([{ value: 8, label: 'After bar 2' }, { value: 12, label: 'After bar 3' }]);
        expect(whyNot(setEnds(every, null))).toBe('Every part repeats until the piece ends, so the piece has to say where that is.');
        // Without the ending, the model refuses the piece: it would have no end.
        const endless = { ...every } as { ends?: number };
        delete endless.ends;
        expect(problemsOf(endless)).toEqual(['parts must have a part that does not repeat without end, or the piece must say how long it is (ends): the piece ends where its longest such part does, and a piece of ostinatos alone would have no end.']);
        // A longer ending: every part goes on to it.
        const longer = done(setEnds(every, 16));
        for (const p of longer.parts) expect(placementOf(longer, p).to, p.name).toBe(16);
        // The piece may end no sooner than its last part comes in: the bells come in on beat five.
        expect(endChoices(every)[0].value).toBe(8);
        expect(problemsOf({ ...every, ends: 4 })).toEqual(['parts[2].entry.at is beat 4, and the piece has ended by then (it is 4 beats long): an ostinato does not make the piece longer.']);
    });

    it('"Repeat" for the longest part does not cut it short: the piece keeps its length, as an ending that is said, and says so', () => {
        // The example without its bells: the drum repeats, the tune is eight beats and the fruit four.
        const three = done(removePart(EXAMPLE, BELLS));
        expect([three.ends, lengthOf(three)]).toEqual([undefined, 8]);
        const edit = setWhenShorter(three, TUNE, 'ostinato');
        expect(noteOf(edit)).toBe('The piece still ends after bar 2: "Tune" repeating does not make it shorter. You can change that under "The piece ends".');
        const after = done(edit);
        expect([after.ends, lengthOf(after)]).toEqual([8, 8]);
        // Every beat of the tune is still played.
        expect(placedEvents(after, part(after, TUNE)).reduce((n, e) => n + e.beats, 0)).toBe(8);
        // A part that is not the longest set to repeat leaves the ending to the parts, as before: nothing is said.
        const fruit = setWhenShorter(three, FRUIT, 'ostinato');
        expect([noteOf(fruit), done(fruit).ends, lengthOf(done(fruit))]).toEqual([undefined, undefined, 8]);
        // Put back to play once, the tune says where the piece ends again, and the ending the page kept is no longer said...
        const back = setWhenShorter(after, TUNE, 'once');
        expect([noteOf(back), done(back).ends, lengthOf(done(back))]).toEqual([undefined, undefined, 8]);
        // ...so the tune tried a bar later and brought back leaves the piece the length it was.
        expect(lengthOf(done(setEntry(done(setEntry(done(back), TUNE, 4)), TUNE, 0)))).toBe(8);
        // An ending a teacher chose that says more than the parts do stays said through the same steps.
        const chosen = done(setEnds(three, 16));
        expect(done(setWhenShorter(done(setWhenShorter(chosen, TUNE, 'ostinato')), TUNE, 'once')).ends).toBe(16);
        // A number of times taken away again hands the ending back to the other parts: that is not "Repeat" being chosen.
        const thrice = done(setTimes(EXAMPLE, DRUM, 3));
        expect(lengthOf(thrice)).toBe(12);
        expect([done(setTimes(thrice, DRUM, null)).ends, lengthOf(done(setTimes(thrice, DRUM, null)))]).toEqual([undefined, 8]);
    });

    it('a later ending is always there to choose: sixteen bars, or beats, past where the piece ends now', () => {
        const offered = (arr: Arrangement): number[] => endChoices(arr).map((c) => c.value);
        // Two boards of cards, eight beats each and no bars, both repeating: three times round is twenty-four beats.
        let round = done(addPart(done(addPart(null, LONG, { file: 'one.json' })), LONG, { file: 'two.json' }));
        round = done(setWhenShorter(done(setWhenShorter(round, 'part-1', 'ostinato')), 'part-2', 'ostinato'));
        expect([round.time, round.ends]).toEqual([null, 8]);
        expect(offered(round)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
        // The last one chosen, sixteen more are offered after it.
        expect(Math.max(...offered(done(setEnds(round, 24))))).toBe(40);
        // In bars: sixteen bars past the ending the piece has, and never an ending before its parts have finished.
        expect(Math.max(...offered(long))).toBe(16 + 16 * 4);
        expect(offered(long).filter((v) => v !== 0 && v <= 8)).toEqual([]);
        // Never past the longest a piece may be.
        const most = ARRANGEMENT_LIMITS.beats.max;
        expect(Math.max(...offered({ ...round, ends: most - 3 }))).toBe(most);
    });

    it('an ending moved out to a bar line says that, and not that a part had not finished', () => {
        // Eight beats of cards, with an ending said after beat eleven; then four beats in a bar.
        const eleven = done(setEnds(done(addPart(null, LONG, { file: 'long.json' })), 11));
        const barred = setTime(eleven, 4);
        expect(noteOf(barred)).toBe('The piece now ends after bar 3: a piece with bars ends at the end of a bar.');
        expect(done(barred).ends).toBe(12);
    });

    it('a piece with no bars ends after a beat, and any beat from where its parts have finished', () => {
        expect(endChoices(FREE).slice(0, 3)).toEqual([{ value: 0, label: 'When its parts have finished' }, { value: 9, label: 'After beat 9' }, { value: 10, label: 'After beat 10' }]);
        expect(lengthOf(done(setEnds(FREE, 11)))).toBe(11);
    });

    it('where a bar line ends the piece that is said, and where a teacher chose the ending it is not', () => {
        // Three beats of syllables in a piece of four in a bar: the piece goes on to the bar line.
        const short = done(addPart(null, THREE, { file: 'three.json' }));
        const barred = { ...short, time: 4 } as Arrangement;
        expect(validateArrangement(barred)).toEqual([]);
        expect(findingsOf(barred).map((f) => f.code)).toContain('ends-with-its-bar');
        expect(findingsOf({ ...barred, ends: 4 }).map((f) => f.code)).not.toContain('ends-with-its-bar');
    });
});

describe('the count-in, and the steady beat under the parts', () => {
    it('the count-ins offered: none, a bar or two; four beats or eight where the piece has no bars; and the one it has', () => {
        expect(countInChoices(EXAMPLE)).toEqual([{ value: 0, label: 'None' }, { value: 4, label: '1 bar' }, { value: 8, label: '2 bars' }]);
        expect(countInChoices({ countIn: 3, time: 3 })).toEqual([{ value: 0, label: 'None' }, { value: 3, label: '1 bar' }, { value: 6, label: '2 bars' }]);
        expect(countInChoices(FREE)).toEqual([{ value: 0, label: 'None' }, { value: 4, label: '4 beats' }, { value: 8, label: '8 beats' }]);
        // A board's own count of two, in a piece of four in a bar: the list shows what is true, in its place.
        expect(countInChoices({ countIn: 2, time: 4 })).toEqual([{ value: 0, label: 'None' }, { value: 2, label: '2 beats' }, { value: 4, label: '1 bar' }, { value: 8, label: '2 bars' }]);
        // No count-in is longer than the model takes: two bars of eight are not offered.
        expect(countInChoices({ countIn: 0, time: 8 })).toEqual([{ value: 0, label: 'None' }, { value: 8, label: '1 bar' }]);
    });

    it('a count-in is a whole number of beats, up to eight, or none', () => {
        expect(done(setCountIn(EXAMPLE, 8)).countIn).toBe(8);
        expect(done(setCountIn(EXAMPLE, 0)).countIn).toBe(0);
        for (const n of [9, -1, 1.5]) expect(whyNot(setCountIn(EXAMPLE, n)), String(n)).toBe('A count-in is a whole number of beats, up to 8, or none.');
    });

    it('the count-in is heard whether or not the steady beat is: it is what brings everyone in', () => {
        const on = soundOf(EXAMPLE), off = soundOf(done(setBeat(EXAMPLE, false)));
        // With the beat: four counted in, then one for each of eight beats.
        expect(at(on.clicks)).toEqual([0, 0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25, 6, 6.75, 7.5, 8.25]);
        // Without it: the count-in's four, and no click under the parts.
        expect(at(off.clicks)).toEqual([0, 0.75, 1.5, 2.25]);
        // The parts are the same either way: the beat is not one of them.
        expect(off.sounds.map((h) => [h.at, h.gain])).toEqual(on.sounds.map((h) => [h.at, h.gain]));
        expect(off.seconds).toBe(on.seconds);
        // No count-in and no beat: no click at all, and the piece starts at once.
        const bare = soundOf(done(setCountIn(done(setBeat(EXAMPLE, false)), 0)));
        expect(bare.clicks).toEqual([]);
        expect(Math.min(...at(bare.sounds))).toBe(0);
    });

    it('a count-in that is not a whole bar is counted up to the bar line, and the model says how', () => {
        const two = done(setCountIn(EXAMPLE, 2));
        expect(findingsOf(two).find((f) => f.code === 'count-in-part-bar')?.message).toBe('The count-in is 2 beats and the piece has 4 beats in a bar, so it is counted "3, 4" and the piece starts on the next 1.');
        expect(findingsOf(EXAMPLE).some((f) => f.code === 'count-in-part-bar')).toBe(false);
    });
});

describe('what plays a part, and how loud', () => {
    it('a rhythm is offered percussion and a tune is offered sounds that have its pitches: neither is offered the other\'s', () => {
        expect(voiceChoices(part(EXAMPLE, DRUM))).toEqual(INSTRUMENTS.map((i) => ({ value: i.id, label: i.name })));
        expect(voiceChoices(part(EXAMPLE, DRUM)).map((c) => c.value)).toEqual(['clap', 'woodblock', 'claves', 'drum', 'shaker']);
        expect(voiceChoices(part(EXAMPLE, TUNE))).toEqual(PITCH_SOUNDS.map((s) => ({ value: s.id, label: s.name })));
        expect(voiceChoices(part(EXAMPLE, BELLS)).map((c) => c.value)).toEqual(['bell', 'xylophone', 'organ']);
    });

    it('a wood block does not play a tune, and a bell does not play a rhythm: each is refused in words', () => {
        expect(whyNot(setVoice(EXAMPLE, TUNE, 'woodblock'))).toBe('"Tune" is a tune: it is played on a bell, a xylophone or the soft organ, which have its pitches.');
        expect(whyNot(setVoice(EXAMPLE, DRUM, 'bell'))).toBe('"Drum" is a rhythm: it is played on a clap, a wood block, claves, a hand drum or a shaker.');
        expect(whyNot(setVoice(EXAMPLE, DRUM, 'kazoo'))).toMatch(/^"Drum" is a rhythm/);
    });

    it('another sound changes what is heard of that part and nothing else', () => {
        const claves = done(setVoice(EXAMPLE, DRUM, 'claves'));
        expect(part(claves, DRUM).sound).toEqual({ ...part(EXAMPLE, DRUM).sound, voice: 'claves' });
        expect(part(claves, DRUM).music).toBe(part(EXAMPLE, DRUM).music);
        // The same beats, another instrument: its hits fall where they did, and sound different.
        const was = soundOf(EXAMPLE, { only: DRUM }), now = soundOf(claves, { only: DRUM });
        expect(at(now.sounds)).toEqual(at(was.sounds));
        expect(apart(mixHits(now.sounds, now.seconds), mixHits(was.sounds, was.seconds))).toBeGreaterThan(0.01);
        // The others are as they were: the same sounds, to the sample. (The piece's one level is the whole piece's, so
        // it is their own sounds that are compared and not the mix, which another instrument may bring down by another number.)
        const others = (arr: Arrangement) => mixHits(soundOf(arr, { without: DRUM }).sounds, soundOf(arr).seconds);
        expect(apart(others(claves), others(EXAMPLE))).toBe(0);
        expect(apart(others(claves), mixHits(soundOf(EXAMPLE).sounds, soundOf(EXAMPLE).seconds))).toBeGreaterThan(0.01);
        // A tune on the organ: its notes at the same pitches, held.
        const organ = done(setVoice(EXAMPLE, TUNE, 'organ'));
        expect(at(soundOf(organ, { only: TUNE }).sounds)).toEqual(at(soundOf(EXAMPLE, { only: TUNE }).sounds));
    });

    it('how loud is three levels and silent, in words', () => {
        expect(LOUDNESS.map((l) => [l.value, l.label, l.volume])).toEqual([['loud', 'Loud', 100], ['medium', 'Medium', 60], ['quiet', 'Quiet', 30], ['silent', 'Silent', 0]]);
        const of = (sound: Partial<Part['sound']>): Loudness => loudnessOf({ sound: { voice: 'drum', volume: 100, muted: false, solo: false, ...sound } });
        expect([100, 61, 60, 46, 45, 30, 1].map((volume) => of({ volume }))).toEqual(['loud', 'medium', 'medium', 'medium', 'medium', 'quiet', 'quiet']);
        // Half way between two levels is the louder of them.
        expect(of({ volume: 80 })).toBe('loud');
        expect(of({ volume: 0 })).toBe('silent');
        expect(of({ volume: 100, muted: true })).toBe('silent');
    });

    it('quiet is quieter by its level; silent is muted and keeps the level it had, to come back to', () => {
        const quiet = done(setLoudness(EXAMPLE, BELLS, 'quiet'));
        expect(part(quiet, BELLS).sound).toEqual({ voice: 'bell', volume: 30, muted: false, solo: false });
        expect(levelsOf(quiet).get(BELLS)).toBe(0.3);
        const was = soundOf(EXAMPLE, { only: BELLS }).sounds, now = soundOf(quiet, { only: BELLS }).sounds;
        expect(now.map((h) => h.gain)).toEqual(was.map((h) => h.gain * 0.3));
        const silent = done(setLoudness(quiet, BELLS, 'silent'));
        expect(part(silent, BELLS).sound).toEqual({ voice: 'bell', volume: 30, muted: true, solo: false });
        expect(loudnessOf(part(silent, BELLS))).toBe('silent');
        expect(levelsOf(silent).get(BELLS)).toBe(0);
        // Nothing of it is in what is heard, and the others are as they were.
        expect(soundOf(silent).sounds).toHaveLength(soundOf(EXAMPLE).sounds.length - was.length);
        // Loud again: heard, at the level asked for.
        expect(part(done(setLoudness(silent, BELLS, 'loud')), BELLS).sound).toEqual({ voice: 'bell', volume: 100, muted: false, solo: false });
        expect(whyNot(setLoudness(EXAMPLE, BELLS, 'deafening' as Loudness))).toBe('A part is loud, medium, quiet or silent.');
    });

    it('a silent part\'s lane is shown as any other\'s: its sound is put away, not what its group plays', () => {
        const silent = done(setLoudness(EXAMPLE, BELLS, 'silent'));
        expect(lanesOfPiece(silent, 8)).toEqual(lanesOfPiece(EXAMPLE, 8));
        expect(laneOf(silent, part(silent, BELLS))).toEqual(laneOf(EXAMPLE, part(EXAMPLE, BELLS)));
    });
});

describe('what is heard at a rehearsal is a choice for the sitting, and no part of the piece', () => {
    it('every part; one part alone; or the others without it', () => {
        expect([...levelsOf(EXAMPLE)]).toEqual([[DRUM, 1], [TUNE, 1], [BELLS, 1], [FRUIT, 1]]);
        expect([...levelsOf(EXAMPLE, { only: BELLS })]).toEqual([[DRUM, 0], [TUNE, 0], [BELLS, 1], [FRUIT, 0]]);
        expect([...levelsOf(EXAMPLE, { without: BELLS })]).toEqual([[DRUM, 1], [TUNE, 1], [BELLS, 0], [FRUIT, 1]]);
        // One alone and the others without it are, between them, every sound of the piece.
        const all = soundOf(EXAMPLE).sounds.length, alone = soundOf(EXAMPLE, { only: BELLS }).sounds.length, others = soundOf(EXAMPLE, { without: BELLS }).sounds.length;
        expect(alone + others).toBe(all);
        expect(alone).toBeGreaterThan(0);
        // The beat and the count-in are heard whichever is chosen, and the track is as long.
        for (const hear of [{ only: BELLS }, { without: BELLS }]) {
            expect(at(soundOf(EXAMPLE, hear).clicks)).toEqual(at(soundOf(EXAMPLE).clicks));
            expect(soundOf(EXAMPLE, hear).seconds).toBe(soundOf(EXAMPLE).seconds);
        }
    });

    it('a part that is silent is heard when it is asked for alone, and is not among the others', () => {
        const silent = done(setLoudness(EXAMPLE, BELLS, 'silent'));
        expect(levelsOf(silent, { only: BELLS }).get(BELLS)).toBe(1);
        expect(levelsOf(silent, { without: DRUM }).get(BELLS)).toBe(0);
    });

    it('two tunes are each heard as its own board sounds, together and apart: neither is moved to suit the other', () => {
        // The tune in G and the bells with do on C, as each board plays by itself at the piece's tempo.
        const tune = part(EXAMPLE, TUNE), bells = part(EXAMPLE, BELLS);
        const seconds = soundOf(EXAMPLE).seconds;
        const ownTune = pitchHitsOf({ ...(tune.music.definition as PitchDefinition), tempo: 80, countIn: 4 }, 'bell').bells;
        const ownBells = pitchHitsOf({ ...(bells.music.definition as PitchDefinition), tempo: 80, countIn: 8 }, 'bell').bells;
        expect(apart(mixHits(soundOf(EXAMPLE, { only: TUNE }).sounds, seconds), mixHits(ownTune, seconds))).toBe(0);
        expect(apart(mixHits(soundOf(EXAMPLE, { only: BELLS }).sounds, seconds), mixHits(ownBells, seconds))).toBe(0);
        // That they are not in one key is said, and nothing is claimed of how they sound together.
        expect(findingsOf(EXAMPLE).filter((f) => f.code === 'keys-differ').map((f) => f.message)).toEqual(['The tunes of this piece are not in one key: "Tune" is in G major; "Bells" has do on C. Nothing has been moved: each sounds where its own music puts it.']);
    });
});

describe('a tune\'s tonic for this piece', () => {
    const moved = frozen(done(setTonic(EXAMPLE, BELLS, 67)));

    it('a tune has a tonic, a rhythm has none, and written pitches have no do', () => {
        const withNotes = done(addPart(EXAMPLE, NOTES, { file: 'notes.json' }));
        const notes = withNotes.parts[4];
        expect(EXAMPLE.parts.map(tonicOf)).toEqual([null, 55, 60, null]);
        expect(EXAMPLE.parts.map(tonicLabel)).toEqual([null, 'Key', 'Do is on', null]);
        expect(EXAMPLE.parts.map(tonalSaid)).toEqual([null, 'in G major', 'do on C', null]);
        expect([tonicOf(notes), tonicLabel(notes), tonalSaid(notes)]).toEqual([null, null, 'written pitches, with no do']);
        // Nothing is offered for what has no tonic, and nothing is assumed for it.
        expect(tonicChoices(withNotes, notes)).toEqual([]);
        expect(tonicChoices(EXAMPLE, part(EXAMPLE, DRUM))).toEqual([]);
        expect(whyNot(setTonic(EXAMPLE, DRUM, 60))).toBe('"Drum" is a rhythm: it has no pitch to move.');
        expect(whyNot(setTonic(withNotes, notes.id, 62))).toBe('"notes" is written pitches, which have no do to put anywhere else. To change its notes, change its board where it was made and add it again.');
        // A piece with written pitches in it says only what it knows: the two tunes that have a tonic are not in one key.
        expect(findingsOf(withNotes).filter((f) => f.code === 'keys-differ').map((f) => f.message)).toEqual(['The tunes of this piece are not in one key: "Tune" is in G major; "Bells" has do on C. Nothing has been moved: each sounds where its own music puts it.']);
    });

    it('where it may be put: where it was made, and where another tune of the piece has its own', () => {
        expect(tonicChoices(EXAMPLE, part(EXAMPLE, BELLS))).toEqual([{ value: 60, label: 'C, as it was made' }, { value: 67, label: 'G, as "Tune" has' }]);
        // The tune on the stave cannot be written from C, so that is not offered for it: only where it was made.
        expect(tonicChoices(EXAMPLE, part(EXAMPLE, TUNE))).toEqual([{ value: 55, label: 'G major, as it was made' }]);
        // Every place offered is one the part can still be shown from.
        for (const p of [part(EXAMPLE, TUNE), part(EXAMPLE, BELLS)]) for (const c of tonicChoices(EXAMPLE, p)) expect(laneOf(EXAMPLE, { ...p, ...(c.value === tonicOf(p) ? {} : { tonic: c.value }) }).ok, `${p.name} from ${c.label}`).toBe(true);
    });

    it('do on a name is one pitch: the same however the lane is drawn and wherever the tune was made', () => {
        // The app's own do for every name it has one for (the B flat below middle C to the F above), and the pitch just
        // above them for the four it has none of: so do on G is the G above middle C, where the tune in G has its own do.
        expect([58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69].map(doOn)).toEqual([58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69]);
        expect([46, 48, 50, 53, 55, 70, 72, 77, 79].map(doOn)).toEqual([58, 60, 62, 65, 67, 58, 60, 65, 67]);
        const sounding = (p: Part): (number | null)[] => p.music.definition.events.map((e) => midiOf(musicAsPlayed(p).definition as PitchDefinition, e as never));
        // The tune's first note is do: the G above middle C. Its filed tonic, 55, is the stave key's own number.
        expect(sounding(part(EXAMPLE, TUNE))[0]).toBe(67);
        // The bells as bells, as hand signs and on the stave: one offer, one pitch, one sound.
        const drawn = [EXAMPLE, done(setShown(EXAMPLE, BELLS, { as: 'cards', set: 'handsigns' })), done(setShown(EXAMPLE, BELLS, { as: 'stave', colours: false, names: true }))];
        for (const arr of drawn) {
            expect(tonalProposals(arr)).toEqual([{ part: BELLS, tonic: 67, label: 'Try "Bells" with do on G' }]);
            const tried = part(done(setTonic(arr, BELLS, 67)), BELLS);
            expect(sounding(tried)).toEqual([67, 74]);
            expect(tonalSaid(tried)).toBe('do on G here (made do on C)');
        }
        // Bells made with do on the B flat below middle C, beside bells with do on the F above it: put where the others
        // are, on that F and not the F below, which is nearer and is a do no board can be made with.
        const flat = cardBoard('flat.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 58 }).music;
        const onF = cardBoard('f.json', 'pitch', [['do', 2], ['mi', 2]], { title: 'My Pitch board', tonic: 65 }).music;
        const pair = done(addPart(done(addPart(null, flat, { file: 'flat.json' })), onF, { file: 'f.json' }));
        expect(tonicChoices(pair, part(pair, 'part-1')).map((c) => c.value)).toEqual([58, 65]);
        // Where the lane cannot show the tune from there, it is not offered, and no other octave is put in its place:
        // bells up to high do, drawn on the stave, would need the G above its top line.
        const high = cardBoard('high do.json', 'pitch', [['do', 2], ['do-high', 2]], { title: 'My Pitch board' }).music;
        const tall = done(addPart(done(removePart(EXAMPLE, BELLS)), high, { file: 'high do.json' }));
        const id = tall.parts[tall.parts.length - 1].id;
        expect(tonicChoices(tall, part(tall, id)).map((c) => c.value)).toEqual([60, 67]);
        const onStave = done(setShown(tall, id, { as: 'stave', colours: false, names: true }));
        expect(tonicChoices(onStave, part(onStave, id)).map((c) => c.value)).toEqual([60]);
        expect(tonalProposals(onStave)).toEqual([]);
    });

    it('a place two other tunes share is offered once', () => {
        // Bells with do on C, beside bells with do on F sharp.
        const sharp = cardBoard('sharp.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 66 }).music;
        const low = cardBoard('low.json', 'pitch', [['do', 2], ['mi', 2]], { title: 'My Pitch board' }).music;
        const two = done(addPart(done(addPart(null, low, { file: 'low.json' })), sharp, { file: 'sharp.json' }));
        const offered = tonicChoices(two, part(two, 'part-1'));
        expect(offered.map((c) => c.value)).toEqual([60, 66]);
        expect(offered[1].label).toMatch(/, as "sharp" has$/);
        // Two more sets with do on F sharp, an octave apart: still one place, offered once.
        const four = done(addPart(done(addPart(two, sharp, { file: 'sharp two.json' })), cardBoard('deep.json', 'pitch', [['do', 4]], { title: 'My Pitch board', tonic: 54 }).music, { file: 'deep.json' }));
        expect(tonicChoices(four, part(four, 'part-1')).map((c) => c.value)).toEqual([60, 66]);
    });

    it('a tune on the stave put somewhere else is written from there, in that key, and its own music is as it was', () => {
        // The tune in G can be written from D, a fourth below: the stave has lines for it there.
        const onD = done(setTonic(EXAMPLE, TUNE, 50));
        const was = laneOf(EXAMPLE, part(EXAMPLE, TUNE)), now = laneOf(onD, part(onD, TUNE));
        if (was.ok === false || now.ok === false || was.as !== 'stave' || now.as !== 'stave') throw new Error('the tune is not on the stave');
        expect([(was.tune as StaveTune).tonic, (now.tune as StaveTune).tonic]).toEqual([55, 50]);
        expect(now.tune.notes.map((n) => [n.at, n.beats])).toEqual(was.tune.notes.map((n) => [n.at, n.beats]));
        expect(part(onD, TUNE).music).toBe(part(EXAMPLE, TUNE).music);
        expect(tonalSaid(part(onD, TUNE))).toBe('in D major here (made in G major)');
    });

    it('put on G, the bells sound as their own board would with do on G, and their own music is as it was', () => {
        expect(part(moved, BELLS).tonic).toBe(67);
        expect(validateArrangement(moved)).toEqual([]);
        expect(part(moved, BELLS).music).toBe(part(EXAMPLE, BELLS).music);
        expect((part(moved, BELLS).music.definition as PitchDefinition).tonic).toBe(60);
        expect(tonicOf(part(moved, BELLS))).toBe(67);
        // As played: the same notes of the same scale, from another tonic. The part's own music is not what is changed.
        const played = musicAsPlayed(part(moved, BELLS));
        expect(played).not.toBe(part(moved, BELLS).music);
        expect((played.definition as PitchDefinition).tonic).toBe(67);
        expect(played.definition.events).toBe(part(moved, BELLS).music.definition.events);
        expect(musicAsPlayed(part(EXAMPLE, BELLS))).toBe(part(EXAMPLE, BELLS).music);
        expect(musicAsPlayed(part(EXAMPLE, DRUM))).toBe(part(EXAMPLE, DRUM).music);
        // In sound: exactly the board with do on G, and not the board as it was made.
        const seconds = soundOf(moved).seconds;
        const own = part(EXAMPLE, BELLS).music.definition as PitchDefinition;
        const here = mixHits(soundOf(moved, { only: BELLS }).sounds, seconds);
        expect(apart(here, mixHits(pitchHitsOf({ ...own, tonic: 67, tempo: 80, countIn: 8 }, 'bell').bells, seconds))).toBe(0);
        expect(apart(here, mixHits(pitchHitsOf({ ...own, tempo: 80, countIn: 8 }, 'bell').bells, seconds))).toBeGreaterThan(0.01);
        // The tune is not touched by it.
        expect(apart(mixOf(moved, { only: TUNE }).samples, mixOf(EXAMPLE, { only: TUNE }).samples)).toBe(0);
    });

    it('it is said for what it is: where it is here, and where it was made', () => {
        expect(tonalSaid(part(moved, BELLS))).toBe('do on G here (made do on C)');
        // The tunes are in one key now, so that note is gone.
        expect(findingsOf(moved).some((f) => f.code === 'keys-differ')).toBe(false);
        // Where it was made is still offered, and what it has now is among the choices.
        expect(tonicChoices(moved, part(moved, BELLS))).toEqual([{ value: 60, label: 'C, as it was made' }, { value: 67, label: 'G, as "Tune" has' }]);
        // A tonic the page would not have offered (a piece made elsewhere) is still among the choices, as what it has.
        const low = done(setTonic(EXAMPLE, BELLS, 55));
        expect(tonicChoices(low, part(low, BELLS))).toEqual([{ value: 60, label: 'C, as it was made' }, { value: 67, label: 'G, as "Tune" has' }, { value: 55, label: 'G' }]);
    });

    it('where one tune has been moved and the tunes are still not in one key, the note says which is where it is "here", and that no other has been moved', () => {
        const onD = cardBoard('high.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 62 }).music;
        const three = done(addPart(EXAMPLE, onD, { file: 'high.json' }));
        const one = done(setTonic(three, BELLS, 55));
        expect(findingsOf(one).filter((f) => f.code === 'keys-differ').map((f) => f.message)).toEqual([
            'The tunes of this piece are not in one key: "Tune" is in G major; "Bells" has do on G here; "high" has do on D. No other has been moved.',
        ]);
    });

    it('back where it was made: by its own tonic, or by none; and the piece is as it was', () => {
        for (const to of [60, null]) {
            const back = done(setTonic(moved, BELLS, to));
            expect('tonic' in part(back, BELLS), String(to)).toBe(false);
            expect(back).toEqual(EXAMPLE);
        }
    });

    it('nowhere a part cannot still be shown from, and nowhere out of range', () => {
        expect(whyNot(setTonic(EXAMPLE, TUNE, 60))).toBe('"Tune" cannot be shown as it is from C. The stave here cannot write "Tune" as it is: its key, its time or one of its notes is not one this stave writes.');
        for (const to of [47, 73, 60.5]) expect(whyNot(setTonic(EXAMPLE, BELLS, to)), String(to)).toBe('That is higher or lower than a tune can be put here.');
        // Bells shown as written note cards: from D each note has a card, and they are other cards; from G one has none.
        const asNotes = done(setShown(EXAMPLE, BELLS, { as: 'cards', set: 'pitches' }));
        const cards = (arr: Arrangement): (string | null)[] => {
            const lane = laneOf(arr, part(arr, BELLS));
            if (lane.ok === false) throw new Error(lane.why);
            if (lane.as !== 'cards') throw new Error('the bells are not shown as cards');
            return lane.items.map((i) => i.card);
        };
        expect(cards(asNotes)).toEqual(['pitch-c4', 'pitch-g4']);
        expect(cards(done(setTonic(asNotes, BELLS, 62)))).toEqual(['pitch-d4', 'pitch-a4']);
        expect(whyNot(setTonic(asNotes, BELLS, 55))).toBe('"Bells" cannot be shown as it is from G. A note of "Bells" has no card among these: they are the pitches from middle C up to the C above, with no sharps or flats.');
    });

    it('the model takes a tonic only for a tune that has one, in range, and only where it is not the tune\'s own', () => {
        const withTonic = (index: number, tonic: unknown) => problemsOf({ ...EXAMPLE, parts: EXAMPLE.parts.map((p, i) => (i === index ? { ...p, tonic } : p)) });
        expect(withTonic(0, 60)).toEqual(['parts[0].tonic is for a tune: a rhythm has no pitch, and is given none.']);
        expect(withTonic(2, 47)).toEqual(['parts[2].tonic must be a MIDI note number from 48 to 72 (60 is middle C).']);
        expect(withTonic(2, 60)).toEqual(['parts[2].tonic is where the tune\'s own music has it already: it is left out for a tune that sounds where it was made.']);
        expect(withTonic(2, 55)).toEqual([]);
        const withNotes = done(addPart(EXAMPLE, NOTES, { file: 'notes.json' }));
        expect(problemsOf({ ...withNotes, parts: withNotes.parts.map((p, i) => (i === 4 ? { ...p, tonic: 62 } : p)) })).toEqual(['parts[4].tonic is for a tune with a tonic: written pitches have no do to put anywhere else.']);
    });

    it('what may be tried where the tunes are not in one key: one press, never done by itself, and none where they agree', () => {
        expect(tonalProposals(EXAMPLE)).toEqual([{ part: BELLS, tonic: 67, label: 'Try "Bells" with do on G' }]);
        // Nothing has been moved by asking.
        expect(EXAMPLE.parts.every((p) => p.tonic === undefined)).toBe(true);
        // Tried, the tunes agree: there is nothing more to try.
        expect(tonalProposals(moved)).toEqual([]);
        // A piece of rhythms, or of one tune, has nothing to propose.
        expect(tonalProposals(FREE)).toEqual([]);
        expect(tonalProposals(done(removePart(EXAMPLE, BELLS)))).toEqual([]);
        // Three sets of bells, two with do on C and one on D: the one is offered where the two are.
        const onD = cardBoard('high.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 62 }).music;
        const onC = cardBoard('low.json', 'pitch', [['do', 2], ['mi', 2]], { title: 'My Pitch board' }).music;
        const three = done(addPart(done(addPart(done(addPart(null, onD, { file: 'high.json' })), onC, { file: 'low.json' })), onC, { file: 'low two.json' }));
        expect(tonalProposals(three)).toEqual([{ part: 'part-1', tonic: 60, label: 'Try "high" with do on C' }]);
        // Two sets, one on D and one on C: as many in each place, so the place met first is kept and the other is offered it.
        const two = done(addPart(done(addPart(null, onD, { file: 'high.json' })), onC, { file: 'low.json' }));
        expect(tonalProposals(two)).toEqual([{ part: 'part-2', tonic: 62, label: 'Try "low" with do on D' }]);
        // The bells first and the tune on the stave second: the bells' place is met first, but the tune cannot be
        // written from C, so the next place is tried, and it is the bells that may be put where the tune is.
        const bellsFirst = movePart(movePart(EXAMPLE, BELLS, -1), BELLS, -1);
        expect(bellsFirst.parts.map((p) => p.id)).toEqual([BELLS, DRUM, TUNE, FRUIT]);
        expect(tonalProposals(bellsFirst)).toEqual([{ part: BELLS, tonic: 67, label: 'Try "Bells" with do on G' }]);
    });
});

describe('playing the piece from a beat', () => {
    const mix = mixOf(EXAMPLE);

    it('from before the first beat: the count-in is counted up, one to four, and then the beats, each when it is heard', () => {
        const plan = playFrom(EXAMPLE, mix, -1);
        expect(plan.from).toBe(-1);
        // The whole track, and the same one: nothing is copied.
        expect(plan.samples.length).toBe(mix.samples.length);
        expect(plan.samples.buffer).toBe(mix.samples.buffer);
        expect(plan.counts).toEqual([{ count: 1, at: 0 }, { count: 2, at: 0.75 }, { count: 3, at: 1.5 }, { count: 4, at: 2.25 }]);
        expect(plan.beats.map((b) => b.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        plan.beats.forEach((b, i) => expect(b.at).toBeCloseTo((4 + i) * BEAT, 9));
        expect(plan.ends).toBeCloseTo(12 * BEAT, 9);
    });

    it('from a beat of the piece: it starts at once on that beat, with no count-in', () => {
        const plan = playFrom(EXAMPLE, mix, 4);
        expect(plan.from).toBe(4);
        expect(plan.counts).toEqual([]);
        expect(plan.beats.map((b) => b.beat)).toEqual([4, 5, 6, 7]);
        plan.beats.forEach((b, i) => expect(b.at).toBeCloseTo(i * BEAT, 9));
        expect(plan.ends).toBeCloseTo(4 * BEAT, 9);
        // The sound is the mix from the sample that beat begins on: the count-in's four beats and four of the piece in.
        const first = Math.round(8 * BEAT * SAMPLE_RATE);
        expect(plan.into).toBe(4);
        expect(plan.samples.length).toBe(mix.samples.length - first);
        // Notes struck before that beat are still sounding there, so the start is a copy in which they come in over a
        // hundredth of a second; from then on it is the mix to the sample.
        const rise = Math.round(RISE_SECONDS * SAMPLE_RATE);
        expect(rise).toBe(441);
        expect(plan.samples.buffer).not.toBe(mix.samples.buffer);
        for (const i of [rise, rise + 1, 4410, 22050, plan.samples.length - 1]) expect(plan.samples[i]).toBe(mix.samples[first + i]);
        // From the piece's first beat nothing is sounding yet (the count-in's clicks have died away): the mix itself, not copied.
        const top = playFrom(EXAMPLE, mix, 0);
        expect(top.samples.buffer).toBe(mix.samples.buffer);
        expect(top.samples.byteOffset).toBe(mix.samples.byteOffset + Math.round(4 * BEAT * SAMPLE_RATE) * Float64Array.BYTES_PER_ELEMENT);
    });

    it('a note held over the beat it is played from goes on sounding, and is not struck again', () => {
        // The tune alone. Its note struck on beat four is held over the bar line: nothing of the tune is struck on beat five.
        const tune = mixOf(EXAMPLE, { only: TUNE });
        const struck = at(soundOf(EXAMPLE, { only: TUNE }).sounds);
        expect(struck).toEqual([3, 3.75, 5.25, 7.5]);
        expect(struck).not.toContain(8 * BEAT);
        // The steady beat is taken out, so that what is left at the start is the tune's own sound.
        const quiet = done(setBeat(EXAMPLE, false));
        const alone = mixOf(quiet, { only: TUNE });
        const plan = playFrom(quiet, alone, 4);
        // The loudest the sound is in the tenth of a second from a sample on.
        const loudest = (samples: ArrayLike<number>, from: number): number => {
            let most = 0;
            for (let i = from; i < from + SAMPLE_RATE / 10; i++) most = Math.max(most, Math.abs(samples[i]));
            return most;
        };
        const first = alone.samples.length - plan.samples.length;
        expect(first).toBe(Math.round(8 * BEAT * SAMPLE_RATE));
        // Played from beat five, the note struck a beat before is still ringing: there is sound at once...
        const ringing = loudest(plan.samples, 0);
        expect(ringing).toBeGreaterThan(0.01);
        // ...and it is a bell dying away, not a bell struck: a beat earlier, where it was struck, it was several times as loud.
        const struckThen = loudest(alone.samples, first - Math.round(BEAT * SAMPLE_RATE));
        expect(struckThen).toBeGreaterThan(ringing * 3);
        // It is the very sound the whole piece has there, to the sample, once it has come in: one mix, played from part of the way in.
        for (const i of [441, 442, 4410, 22050]) expect(plan.samples[i]).toBe(alone.samples[first + i]);
        expect(tune.samples.length).toBe(alone.samples.length);
        // It comes in from nothing: the loudspeaker is not asked to start in the middle of a wave.
        expect(plan.samples[0]).toBe(0);
        expect(Math.abs(alone.samples[first])).toBeGreaterThan(0);
        for (const i of [1, 110, 220, 440]) expect(plan.samples[i]).toBeCloseTo(alone.samples[first + i] * (i / 441), 12);
    });

    it('what was sounding before the place a piece is picked up is told apart from what is struck there, to the sample', () => {
        // The tune alone with no beat under it, so that what sounds is its notes and nothing else. Its second note is
        // struck on the second beat (the sixth of the track) and held for two.
        const quiet = done(setBeat(EXAMPLE, false));
        const alone = mixOf(quiet, { only: TUNE });
        const sounds = soundOf(quiet, { only: TUNE }).sounds;
        const second = sounds[1];
        const on = Math.round(second.at * SAMPLE_RATE);
        expect(on).toBe(Math.round(5 * BEAT * SAMPLE_RATE));
        const by = alone.master * alone.held;
        const own = mixHits([{ at: 0, voice: second.voice, gain: second.gain * by }], second.voice.length);
        const carried = alone.carried(on, 441);
        // On the sample a note is struck, what is carried is the note before it ringing on, and not the note struck.
        for (const i of [0, 1, 100, 440]) expect(alone.samples[on + i] - carried[i]).toBeCloseTo(own[i], 12);
        // Part of the way through that note, with nothing struck since, everything sounding is carried.
        const mid = on + Math.round(0.6 * BEAT * SAMPLE_RATE);
        const all = alone.carried(mid, 441);
        for (const i of [0, 1, 100, 440]) expect(all[i]).toBeCloseTo(alone.samples[mid + i], 12);
        // Before anything has sounded, nothing is.
        expect([...alone.carried(0, 8)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
        // So a piece picked up on that beat has the note struck there whole, from its first sample.
        const plan = playFrom(quiet, alone, 1);
        for (const i of [0, 1, 100, 440, 441, 4410]) expect(plan.samples[i] - (i < 441 ? carried[i] * (i / 441) : carried[i] ?? 0), String(i)).toBeCloseTo(i < 441 ? own[i] : alone.samples[on + i], 12);
    });

    it('picked up part of the way through a beat: the beat is not begun again, and the note being held is not struck again', () => {
        const quiet = done(setBeat(EXAMPLE, false));
        const alone = mixOf(quiet, { only: TUNE });
        // Six tenths of the way through the second beat, where the tune's second note is being held.
        const plan = playOn(quiet, alone, 1.6);
        expect([plan.from, plan.into]).toEqual([1, 1.6]);
        expect(plan.counts).toEqual([]);
        // The beat it is in began before the sound does; the next comes when it was due, four tenths of a beat on.
        expect(plan.beats.map((b) => b.beat)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(plan.beats[0].at).toBeCloseTo(-0.6 * BEAT, 9);
        expect(plan.beats[1].at).toBeCloseTo(0.4 * BEAT, 9);
        expect(plan.ends).toBeCloseTo(6.4 * BEAT, 9);
        const first = Math.round(5.6 * BEAT * SAMPLE_RATE);
        expect(plan.samples.length).toBe(alone.samples.length - first);
        // It starts from nothing, and is the mix from there once the note has come in.
        expect(plan.samples[0]).toBe(0);
        for (const i of [441, 4410]) expect(plan.samples[i]).toBe(alone.samples[first + i]);
        // The note is ringing on, far quieter than where it was struck: it is not struck a second time.
        const loudest = (samples: ArrayLike<number>, from: number, to: number): number => {
            let most = 0;
            for (let i = from; i < to; i++) most = Math.max(most, Math.abs(samples[i]));
            return most;
        };
        const struck = loudest(alone.samples, Math.round(5 * BEAT * SAMPLE_RATE), Math.round(5.1 * BEAT * SAMPLE_RATE));
        expect(loudest(plan.samples, 0, Math.round(0.4 * BEAT * SAMPLE_RATE))).toBeLessThan(struck / 2);
    });

    it('picked up in the count-in: the count it is in is the first, and the rest come when they were due', () => {
        const plan = playOn(EXAMPLE, mix, -2.5);
        expect([plan.from, plan.into]).toEqual([-1, -2.5]);
        expect(plan.counts.map((c) => c.count)).toEqual([2, 3, 4]);
        // Times are from the sample the sound starts on, which is the nearest to that place: within half a sample.
        [-0.5, 0.5, 1.5].forEach((beats, i) => expect(Math.abs(plan.counts[i].at - beats * BEAT)).toBeLessThan(0.6 / SAMPLE_RATE));
        expect(plan.beats).toHaveLength(8);
        expect(Math.abs(plan.beats[0].at - 2.5 * BEAT)).toBeLessThan(0.6 / SAMPLE_RATE);
        // No further back than the count-in's first beat, and no further on than the end of the track.
        const before = playOn(EXAMPLE, mix, -99);
        expect([before.from, before.into, before.counts.length, before.samples.length]).toEqual([-1, -4, 4, mix.samples.length]);
        const after = playOn(EXAMPLE, mix, 99);
        expect([after.from, after.beats.length, after.samples.length]).toEqual([7, 1, 0]);
        expect(after.into).toBeCloseTo(mix.samples.length / SAMPLE_RATE / BEAT - 4, 9);
        expect(playOn(EXAMPLE, mix, Number.NaN).into).toBe(-4);
    });

    it('picked up part of the way through the last beat: that beat is not begun again either, and the piece ends when it was due', () => {
        // Six tenths of the way through the eighth beat: four tenths of a beat are left, not the whole of it.
        const plan = playOn(EXAMPLE, mix, 7.6);
        expect([plan.from, plan.into]).toEqual([7, 7.6]);
        expect(plan.beats.map((b) => b.beat)).toEqual([7]);
        expect(plan.beats[0].at).toBeCloseTo(-0.6 * BEAT, 4);
        expect(plan.ends).toBeCloseTo(0.4 * BEAT, 4);
        const first = Math.round(11.6 * BEAT * SAMPLE_RATE);
        expect(plan.samples.length).toBe(mix.samples.length - first);
        // What is struck on that beat is not heard again: the loudest thing left is far quieter than the beat's own start.
        const loudest = (samples: ArrayLike<number>, from: number, to: number): number => {
            let most = 0;
            for (let i = from; i < to; i++) most = Math.max(most, Math.abs(samples[i]));
            return most;
        };
        const on = Math.round(11 * BEAT * SAMPLE_RATE);
        expect(loudest(plan.samples, 0, plan.samples.length)).toBeLessThan(loudest(mix.samples, on, on + Math.round(0.1 * BEAT * SAMPLE_RATE)) / 2);
        // The very end of the last beat is a place too: nothing of the beat is left, and the piece ends there.
        const edge = playOn(EXAMPLE, mix, 7.999);
        expect([edge.from, edge.beats.length]).toEqual([7, 1]);
        expect(edge.ends).toBeCloseTo(0.001 * BEAT, 4);
    });

    it('picked up after the last beat, in the last sounds ringing on: no beat is begun, and the piece has ended', () => {
        // A twentieth of a beat past the end: where a change made in the last moments of the last beat is heard from.
        const plan = playOn(EXAMPLE, mix, 8.05);
        // The last beat is still the one it is in, begun well before; the end is not after the start.
        expect([plan.from, plan.into]).toEqual([7, 8.05]);
        expect(plan.beats).toEqual([{ beat: 7, at: expect.closeTo(-1.05 * BEAT, 4) }]);
        expect(plan.ends).toBeCloseTo(-0.05 * BEAT, 4);
        expect(plan.counts).toEqual([]);
        // What is left to hear is the track from there on, and nothing else.
        const first = Math.round(12.05 * BEAT * SAMPLE_RATE);
        expect(plan.samples.length).toBe(mix.samples.length - first);
        expect(plan.samples.length).toBeGreaterThan(0);
        for (const i of [441, 2000]) expect(plan.samples[i]).toBe(mix.samples[first + i]);
    });

    it('for a player that brings it in as the old sound gives way, the sound is the mix itself: nothing is made to come in twice', () => {
        const quiet = done(setBeat(EXAMPLE, false));
        const alone = mixOf(quiet, { only: TUNE });
        const first = Math.round(5.6 * BEAT * SAMPLE_RATE);
        // Played from there with nothing before it, the held note comes in from nothing over a hundredth of a second...
        const fresh = playOn(quiet, alone, 1.6);
        expect(fresh.samples[0]).toBe(0);
        expect(Math.abs(alone.samples[first])).toBeGreaterThan(0);
        // ...and to take over from the sound already playing it is the mix, sample for sample, and no copy of it: the
        // player's two levels do the bringing in, and add up to one (test/unit/player.test.ts).
        const over = playOn(quiet, alone, 1.6, true);
        expect(over.samples.length).toBe(fresh.samples.length);
        expect(over.samples.buffer).toBe(alone.samples.buffer);
        for (const i of [0, 1, 220, 441, 4410]) expect(over.samples[i]).toBe(alone.samples[first + i]);
        // Everything else about it is the same: the place, the beats and the end.
        expect({ ...over, samples: null }).toEqual({ ...fresh, samples: null });
        // So through the hand-over, with the old sound at (1 - k) and this at k, what is heard is the mix itself: a
        // note struck in that hundredth of a second is heard once, at its own level.
        const on = Math.round(5 * BEAT * SAMPLE_RATE);
        const struck = playOn(quiet, alone, 1, true);
        for (const i of [0, 100, 220, 440]) {
            const k = i / 441;
            expect(alone.samples[on + i] * (1 - k) + struck.samples[i] * k).toBeCloseTo(alone.samples[on + i], 12);
        }
    });

    it('the count-in is counted as its bar is, up from one: never down, and never on past the bar', () => {
        expect(countedAs(EXAMPLE)).toEqual([1, 2, 3, 4]);
        expect(countedAs({ countIn: 8, time: 4 })).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
        expect(countedAs({ countIn: 6, time: 3 })).toEqual([1, 2, 3, 1, 2, 3]);
        // Not whole bars: the piece still starts on the next 1.
        expect(countedAs({ countIn: 4, time: 3 })).toEqual([3, 1, 2, 3]);
        expect(countedAs({ countIn: 2, time: 4 })).toEqual([3, 4]);
        // No bars: one to its last. And no count-in is no counts.
        expect(countedAs({ countIn: 5, time: null })).toEqual([1, 2, 3, 4, 5]);
        expect(countedAs({ countIn: 0, time: 4 })).toEqual([]);
        // The note the page shows of a count-in that is not whole bars says the same count.
        const three = { ...done(setCountIn(EXAMPLE, 4)), time: 3 } as Arrangement;
        expect(findingsOf({ ...three, parts: three.parts.filter((p) => !p.music.bars) }).find((f) => f.code === 'count-in-part-bar')?.message).toContain('counted "3, 1, 2, 3"');
    });

    it('what is no beat of the piece is before its first; past its last is its last', () => {
        expect([-1, -5, 3.5, Number.NaN].map((from) => playFrom(EXAMPLE, mix, from).from)).toEqual([-1, -1, -1, -1]);
        const last = playFrom(EXAMPLE, mix, 100);
        expect(last.from).toBe(7);
        expect(last.beats).toHaveLength(1);
        expect(last.beats[0].beat).toBe(7);
        expect(last.ends).toBeCloseTo(BEAT, 9);
        // From the first beat itself: no count-in, eight beats.
        const first = playFrom(EXAMPLE, mix, 0);
        expect([first.from, first.counts.length, first.beats.length]).toEqual([0, 0, 8]);
        expect(first.ends).toBeCloseTo(8 * BEAT, 9);
    });

    it('a piece with no count-in starts on its first beat', () => {
        const bare = done(setCountIn(EXAMPLE, 0));
        const plan = playFrom(bare, mixOf(bare), -1);
        expect(plan.counts).toEqual([]);
        // Played from before its first beat, as Play does: that is what the plan says, though no count comes first.
        expect(plan.from).toBe(-1);
        expect(playFrom(bare, mixOf(bare), 0).from).toBe(0);
        expect(plan.beats[0]).toEqual({ beat: 0, at: 0 });
        expect(plan.ends).toBeCloseTo(8 * BEAT, 9);
    });

    it('a longer piece is played to the end a teacher said', () => {
        const long = done(setEnds(EXAMPLE, 16));
        const plan = playFrom(long, mixOf(long), 12);
        expect(plan.beats.map((b) => b.beat)).toEqual([12, 13, 14, 15]);
        expect(plan.ends).toBeCloseTo(4 * BEAT, 9);
    });
});

describe('a step that changes nothing gives back the piece it was given', () => {
    const same: readonly (readonly [string, (arr: Arrangement) => Edit])[] = [
        ['the number of times it has: none', (arr) => setTimes(arr, DRUM, null)],
        ['the ending it has: when its parts have finished', (arr) => setEnds(arr, null)],
        ['the count-in it has', (arr) => setCountIn(arr, arr.countIn)],
        ['the steady beat as it is', (arr) => setBeat(arr, arr.beat)],
        ['the sound it is played on', (arr) => setVoice(arr, DRUM, 'drum')],
        ['as loud as it is', (arr) => setLoudness(arr, DRUM, 'loud')],
        ['a tune\'s tonic where its own music has it', (arr) => setTonic(arr, BELLS, 60)],
        ['a tune\'s tonic where it was made, asked for as none', (arr) => setTonic(arr, BELLS, null)],
    ];
    it.each(same)('%s', (_, step) => {
        const edit = step(EXAMPLE);
        expect(edit.ok).toBe(true);
        expect(edit.ok === true && edit.arr).toBe(EXAMPLE);
        expect(edit.ok === true && edit.note).toBeUndefined();
    });
});

describe('every step of a rehearsal leaves what it was given as it was, and the music each part was brought in with', () => {
    const steps: readonly (readonly [string, (arr: Arrangement) => Edit])[] = [
        ['a number of times', (arr) => setTimes(arr, DRUM, 3)],
        ['an ending said', (arr) => setEnds(arr, 16)],
        ['an ending refused', (arr) => setEnds(arr, 4)],
        ['no count-in', (arr) => setCountIn(arr, 0)],
        ['the steady beat off', (arr) => setBeat(arr, false)],
        ['another sound', (arr) => setVoice(arr, TUNE, 'xylophone')],
        ['a sound refused', (arr) => setVoice(arr, TUNE, 'woodblock')],
        ['quiet', (arr) => setLoudness(arr, FRUIT, 'quiet')],
        ['silent', (arr) => setLoudness(arr, FRUIT, 'silent')],
        ['a tonic put somewhere else', (arr) => setTonic(arr, BELLS, 55)],
        ['a tonic refused', (arr) => setTonic(arr, TUNE, 60)],
    ];
    it.each(steps)('%s', (_, step) => {
        const before = JSON.stringify(EXAMPLE);
        const edit = step(EXAMPLE);
        // The example is frozen all the way down: a step that wrote to it would have thrown. It reads the same, too.
        expect(JSON.stringify(EXAMPLE)).toBe(before);
        if (edit.ok === false) return;
        expect(validateArrangement(edit.arr)).toEqual([]);
        for (const p of edit.arr.parts) expect(p.music, p.name).toBe(part(EXAMPLE, p.id).music);
    });
});
