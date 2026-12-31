// The example piece (src/teach/arrangement-demo.ts): four parts over eight beats, each doing something different. It was
// what an empty Ensemble page offered to look at (a song is, now), and is the piece the Ensemble's tests are run on (28 December
// 2026, item 10): the drum's four beats repeat exactly once; the fruit finish after four beats; the bells wait until
// beat five; on beat five the tune's note tied over the bar line goes on, with no second attack, as the bells come in;
// on beat six the drum is playing, the tune has a rest, the bell is still sounding and the fruit have finished.
//
// Here: that it is a piece like any other (its boards are the boards Create makes), where each part lies, what each is
// doing on every beat in state, in words and in sound, and what its lanes show.
import { describe, expect, it } from 'vitest';
import { findingsOf, lengthOf, placementOf, stateAt, validateArrangement, type Arrangement, type Part } from '../../src/music/arrangement';
import { lanesOfPiece, partAt, soundOf, stateShown } from '../../src/teach/arrangement';
import { demoArrangement, demoBoards, demoTune } from '../../src/teach/arrangement-demo';
import { addPart, setEntry, setShown, setWhenShorter, type Edit } from '../../src/teach/arrangement-edit';
import { REST_CARD } from '../../src/teach/lanes';
import { RELEASE_TUNE, cardBoard, staveBoard } from '../e2e/support/boards';

const EX = demoArrangement();
const [DRUM, TUNE, BELLS, FRUIT] = EX.parts;
const done = (edit: Edit): Arrangement => { if (edit.ok === false) throw new Error(edit.why); return edit.arr; };
/** A beat is three quarters of a second at 80, and the piece starts after its count-in of four. */
const BEAT = 60 / 80, START = 4 * BEAT;
/** The beats (from 0, the piece's first) a part's sounds fall on. */
const soundsOn = (arr: Arrangement, part: Part): number[] => soundOf(arr, { only: part.id }).sounds.map((h) => (h.at - START) / BEAT);

describe('the example is a piece like any other', () => {
    it('the model takes it: two bars of four at 80, with a count-in of four and the beat', () => {
        expect(validateArrangement(EX)).toEqual([]);
        expect(EX).toMatchObject({ id: 'example-piece', title: 'Example piece', tempo: 80, countIn: 4, time: 4, beat: true });
        expect(lengthOf(EX)).toBe(8);
        expect(EX.parts.map((p) => [p.id, p.name, p.entry.at, p.entry.whenShorter])).toEqual([
            ['part-1', 'Drum', 0, 'ostinato'], ['part-2', 'Tune', 0, 'once'], ['part-3', 'Bells', 4, 'once'], ['part-4', 'Fruit', 0, 'once'],
        ]);
        expect(demoArrangement('piece-xyz')).toEqual({ ...EX, id: 'piece-xyz' });
    });

    it('its boards are the boards Create makes from the same cards, and its tune the release fixture', () => {
        const boards = demoBoards();
        expect(boards.drum).toEqual(cardBoard('x.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'Drum pattern', tempo: 80, instrument: 'drum' }).music);
        expect(boards.fruit).toEqual(cardBoard('x.json', 'rhythm', [['beet'], ['cherry'], ['shh'], ['avocado']], { title: 'Fruit', tempo: 80, instrument: 'woodblock' }).music);
        expect(boards.bells).toEqual(cardBoard('x.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'Two bells', tempo: 80 }).music);
        expect(demoTune()).toEqual(RELEASE_TUNE);
        const written = staveBoard('x.json', RELEASE_TUNE, { tempo: 80, sound: 'bell' }).music;
        expect(boards.tune).toEqual({ ...written, definition: { ...written.definition, title: 'Tune' } });
    });

    it('each part\'s music is its board\'s, whole, wherever the part lies: waiting, repeating and finishing change none of it', () => {
        const boards = demoBoards();
        expect(DRUM.music.definition).toEqual(boards.drum.definition);
        expect(TUNE.music.definition).toEqual(boards.tune.definition);
        expect(BELLS.music.definition).toEqual(boards.bells.definition);
        expect(FRUIT.music.definition).toEqual(boards.fruit.definition);
        // A rhythm is heard on an instrument, and a tune on a pitched sound: never a tune on a woodblock.
        expect(EX.parts.map((p) => [p.music.kind, p.sound.voice])).toEqual([['rhythm', 'drum'], ['pitch', 'bell'], ['pitch', 'bell'], ['rhythm', 'woodblock']]);
        // A rhythm has no tonic; each tune keeps its own.
        expect(DRUM.music.definition).not.toHaveProperty('tonic');
        expect(TUNE.music.definition).toMatchObject({ tonic: 55 });
        expect(BELLS.music.definition).toMatchObject({ tonic: 60 });
    });

    it('its tunes are in two keys, which is said, and nothing is moved', () => {
        expect(findingsOf(EX)).toEqual([{
            code: 'keys-differ', parts: ['part-2', 'part-3'],
            message: 'Two keys: "Tune" is in G major; "Bells" is in C.',
        }]);
    });
});

describe('the example, beat by beat', () => {
    it('where each part lies: the drum\'s four beats repeat exactly once, the bells wait until beat five, the fruit finish after four', () => {
        expect(placementOf(EX, DRUM)).toEqual({ from: 0, to: 8, repeats: [4] });
        expect(placementOf(EX, TUNE)).toEqual({ from: 0, to: 8, repeats: [] });
        expect(placementOf(EX, BELLS)).toEqual({ from: 4, to: 8, repeats: [] });
        expect(placementOf(EX, FRUIT)).toEqual({ from: 0, to: 4, repeats: [] });
    });

    it('what each is doing on every beat', () => {
        const states = (part: Part) => Array.from({ length: 8 }, (_, b) => stateAt(EX, part, b));
        expect(states(DRUM)).toEqual(Array(8).fill('playing'));
        // A rest written in the tune's own music is its music: on beat six the tune is playing a rest.
        expect(states(TUNE)).toEqual(Array(8).fill('playing'));
        expect(states(BELLS)).toEqual(['waiting', 'waiting', 'waiting', 'waiting', 'playing', 'playing', 'playing', 'playing']);
        expect(states(FRUIT)).toEqual(['playing', 'playing', 'playing', 'playing', 'ended', 'ended', 'ended', 'ended']);
        // After the piece's last beat, a frame still shows that beat.
        for (const p of EX.parts) expect(stateShown(EX, p, 30)).toBe(stateAt(EX, p, 7));
    });

    it('in words, for whoever cannot see the lanes', () => {
        const words = (b: number) => EX.parts.map((p) => partAt(EX, p, b).words);
        expect(words(-1)).toEqual(['starts on beat 1', 'starts on beat 1', 'comes in on beat 5', 'starts on beat 1']);
        expect(words(0)).toEqual(['a crotchet', 'G', 'waits to come in on beat 5', 'Beet']);
        expect(words(2)).toEqual(['a sound, held 2 beats (beat 1 of 2)', 'A, held 2 beats (beat 2 of 2)', 'waits to come in on beat 5', 'a rest']);
        expect(words(3)).toEqual(['a sound, held 2 beats (beat 2 of 2)', 'F♯, held 2 beats (beat 1 of 2)', 'waits to come in on beat 5', 'Avocado']);
        // Beat five: the F sharp goes on, the bells come in, the drum starts again, the fruit have finished.
        expect(words(4)).toEqual(['a crotchet', 'F♯, held 2 beats (beat 2 of 2)', 'Do, held 2 beats (beat 1 of 2)', 'has finished']);
        // Beat six: the drum is playing, the tune has a rest, the bell is still sounding, the fruit have finished.
        expect(words(5)).toEqual(['two quavers', 'a rest', 'Do, held 2 beats (beat 2 of 2)', 'has finished']);
        expect(words(7)).toEqual(['a sound, held 2 beats (beat 2 of 2)', 'G, held 2 beats (beat 2 of 2)', 'Sol, held 2 beats (beat 2 of 2)', 'has finished']);
        expect(words(99)).toEqual(words(7));
    });

    it('in sound: the drum\'s pattern twice, and nothing of it a third time', () => {
        expect(soundsOn(EX, DRUM)).toEqual([0, 1, 1.5, 2, 4, 5, 5.5, 6]);
    });

    it('in sound: the note tied over the bar line is struck once, on beat four, and not again on beat five', () => {
        // G, A, F sharp and G: four notes, four sounds. The rest on beat six is silent.
        expect(soundsOn(EX, TUNE)).toEqual([0, 1, 3, 6]);
        expect(soundsOn(EX, TUNE)).not.toContain(4);
        // Its one sound rings on over the bar line, into beat five: nothing has to strike it again for it to be heard there.
        const struck = soundOf(EX, { only: TUNE.id }).sounds[2];
        expect((struck.at - START) / BEAT).toBe(3);
        expect(struck.voice.length).toBeGreaterThan(BEAT);
    });

    it('in sound: the bells are silent for four beats and come in on beat five; the fruit are silent from beat five', () => {
        expect(soundsOn(EX, BELLS)).toEqual([4, 6]);
        expect(soundsOn(EX, FRUIT)).toEqual([0, 1, 1.5, 3, 3.25, 3.5, 3.75]);
    });

    it('the beat: four clicks of count-in and one for each beat, the first of each bar the accent, and none of them a part\'s sound', () => {
        const { clicks, sounds } = soundOf(EX);
        expect(clicks.map((c) => c.at / BEAT)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        const accent = Math.max(...clicks.map((c) => c.gain));
        expect(clicks.map((c) => c.gain === accent)).toEqual([true, false, false, false, true, false, false, false, true, false, false, false]);
        const clickVoices = new Set(clicks.map((c) => c.voice));
        expect(sounds.some((s) => clickVoices.has(s.voice))).toBe(false);
        // Everything heard together is every part's own sounds, and no more.
        expect(sounds).toHaveLength(8 + 4 + 2 + 7);
    });
});

describe('the example\'s lanes', () => {
    const lanes = lanesOfPiece(EX).lanes;

    it('a lane for each part, in the parts\' order, under its own name, with its section\'s picture', () => {
        expect(lanesOfPiece(EX)).toMatchObject({ time: 4, beats: 8 });
        expect(lanes.map((l) => [l.id, l.name, l.section, l.content?.as])).toEqual([
            ['part-1', 'Drum', 'rhythm', 'line'], ['part-2', 'Tune', 'notation', 'stave'], ['part-3', 'Bells', 'pitch', 'cards'], ['part-4', 'Fruit', 'rhythm', 'cards'],
        ]);
        expect(lanes.map((l) => l.placement)).toEqual(EX.parts.map((p) => placementOf(EX, p)));
        expect(lanes.map((l) => l.beats)).toEqual([8, 8, 8, 4]);
    });

    it('the drum is written on one line twice through, a note to each sound, with the hand drum that plays it under it', () => {
        const drum = lanes[0].content!;
        if (drum.as !== 'line') throw new Error('not a line');
        expect(drum.plays).toBe('Hand drum');
        const quavers = { of: 4, notes: [{ at: 0, lasts: 2 }, { at: 2, lasts: 2 }] };
        expect(drum.rhythm).toEqual({ time: 4, notes: [
            { at: 0, beats: 1, step: 0 }, { at: 1, beats: 1, step: 0, broken: quavers }, { at: 2, beats: 2, step: 0 },
            { at: 4, beats: 1, step: 0 }, { at: 5, beats: 1, step: 0, broken: quavers }, { at: 6, beats: 2, step: 0 },
        ] });
    });

    it('shown as its syllables the drum\'s cards are its three cards twice, tied where held; the bells\' say their lengths', () => {
        const drum = lanesOfPiece(done(setShown(EX, 'part-1', { as: 'cards', set: 'syllables' }))).lanes[0].content!, bells = lanes[2].content!;
        if (drum.as !== 'cards' || bells.as !== 'cards') throw new Error('not cards');
        expect(drum.items.map((i) => [i.at, i.beats, i.card, i.event?.pass])).toEqual([
            [0, 1, 'ta', 0], [1, 1, 'ta-di', 0], [2, 2, 'ta-a', 0], [4, 1, 'ta', 1], [5, 1, 'ta-di', 1], [6, 2, 'ta-a', 1],
        ]);
        expect([drum.ties, drum.lengths]).toEqual([true, false]);
        expect(bells.items.map((i) => [i.at, i.beats, i.card])).toEqual([[4, 2, 'do'], [6, 2, 'sol']]);
        expect([bells.ties, bells.lengths]).toEqual([false, true]);
    });

    it('waiting and finishing put nothing in a lane: no card before the bells come in, none after the fruit, and no rest for either', () => {
        const bells = lanes[2].content!, fruit = lanes[3].content!;
        if (bells.as !== 'cards' || fruit.as !== 'cards') throw new Error('not cards');
        expect(bells.items.some((i) => i.at < 4)).toBe(false);
        expect(bells.items.some((i) => i.card === REST_CARD)).toBe(false);
        // The fruit's one rest is the Shh of its own board, on beat three, and is an event of its music.
        expect(fruit.items.map((i) => [i.at, i.card === REST_CARD, i.event?.id])).toEqual([[0, false, 'card-1'], [1, false, 'card-2'], [2, true, 'card-3'], [3, false, 'card-4']]);
    });

    it('the tune on the stave is the tune as written: one note of two beats from beat four, over the bar line', () => {
        const tune = lanes[1].content!;
        if (tune.as !== 'stave') throw new Error('not a stave');
        expect(tune.tune.time).toBe(4);
        expect(tune.tune.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats])).toEqual([[0, 1], [1, 2], [3, 2], [6, 2]]);
    });

    it('play once, then show rests: a rest on each beat after the music, to the end, which is no event of its music', () => {
        const resting = done(setWhenShorter(EX, 'part-4', 'silent'));
        const fruit = lanesOfPiece(resting).lanes[3];
        if (fruit.content?.as !== 'cards') throw new Error('not cards');
        expect(fruit.content.items.slice(4).map((i) => [i.at, i.card, i.event])).toEqual([[4, REST_CARD, null], [5, REST_CARD, null], [6, REST_CARD, null], [7, REST_CARD, null]]);
        expect(fruit.placement).toEqual({ from: 0, to: 8, repeats: [] });
        expect(fruit.beats).toBe(8);
        expect(partAt(resting, resting.parts[3], 5)).toEqual({ state: 'resting', words: 'rests to the end' });
        // It sounds exactly as it does when it plays once: the two differ in what is shown.
        expect(soundsOn(resting, resting.parts[3])).toEqual(soundsOn(EX, FRUIT));
    });

    it('a part that cannot be shown as it is set keeps its lane, empty, and says why', () => {
        const odd: Arrangement = { ...EX, parts: EX.parts.map((p) => (p.id === 'part-1' ? { ...p, shown: { as: 'cards', set: 'pitch' } } : p)) };
        const lane = lanesOfPiece(odd).lanes[0];
        expect(lane).toMatchObject({ content: null, why: '"Drum" is a rhythm, and these cards are not rhythm cards.', beats: 0, section: 'pitch' });
        expect(partAt(odd, odd.parts[0], 2)).toEqual({ state: 'playing', words: 'is playing' });
        // The other lanes are as they were.
        expect(lanesOfPiece(odd).lanes.slice(1)).toEqual(lanes.slice(1));
    });

    it('a tune shown as syllables has its held notes tied, and says so', () => {
        const said = done(setShown(EX, 'part-2', { as: 'cards', set: 'syllables' }));
        const tune = said.parts[1];
        // The F sharp over the bar line: a card on beat four, and one tied on from it on beat five.
        expect(partAt(said, tune, 3).words).toBe('Ta');
        expect(partAt(said, tune, 4).words).toBe('Ta (tied on)');
        expect(soundsOn(said, tune)).toEqual(soundsOn(EX, TUNE));
    });

    it('whether a lane\'s cards are tied or say their lengths goes by the cards it is shown as, not by what it was made as', () => {
        const content = (arr: Arrangement, lane: number) => {
            const c = lanesOfPiece(arr).lanes[lane].content;
            if (c?.as !== 'cards') throw new Error('not cards');
            return { ties: c.ties, lengths: c.lengths, cards: c.items.map((i) => [i.at, i.beats, i.card]) };
        };
        // The tune, written on the stave, shown as syllables and as bells.
        expect(content(done(setShown(EX, 'part-2', { as: 'cards', set: 'syllables' })), 1)).toMatchObject({ ties: true, lengths: false });
        expect(content(done(setShown(EX, 'part-2', { as: 'cards', set: 'pitch' })), 1)).toEqual({
            ties: false, lengths: true,
            // Each note is the bell of its scale point, held for its beats: the F sharp under do is ti, for two beats.
            cards: [[0, 1, 'do'], [1, 2, 're'], [3, 2, 'ti'], [5, 1, REST_CARD], [6, 2, 'do']],
        });
        // The bells, made as bells, shown as the syllables of their rhythm.
        expect(content(done(setShown(EX, 'part-3', { as: 'cards', set: 'syllables' })), 2)).toEqual({ ties: true, lengths: false, cards: [[4, 2, 'ta-a'], [6, 2, 'ta-a']] });
    });

    it('a board of cards on the stave of a piece in bars is drawn to the end of the bar it ends in, as written music is', () => {
        // Three beats of bells (do for two, sol for one) in a piece in four, shown on the stave.
        const three = cardBoard('three.json', 'pitch', [['do', 2], ['sol', 1]], { title: 'My Pitch board' }).music;
        const withThree = done(setShown(done(addPart(EX, three, { file: 'three.json' })), 'part-5', { as: 'stave', colours: false, names: true }));
        const lane = lanesOfPiece(withThree).lanes[4];
        expect(lane.content?.as).toBe('stave');
        // Its music is three beats, and it has finished after them; its stave goes on to the bar line.
        expect(lane.placement).toEqual({ from: 0, to: 3, repeats: [] });
        expect(lane.beats).toBe(4);
        // Coming in on beat six, it ends in the second bar, and its stave is drawn to the end of that.
        const later = lanesOfPiece(done(setEntry(withThree, 'part-5', 5))).lanes[4];
        expect(later.placement).toEqual({ from: 5, to: 8, repeats: [] });
        expect(later.beats).toBe(8);
        // In a piece with no bars there is no bar to fill: it reaches as far as its music.
        const free: Arrangement = { ...withThree, time: null, parts: withThree.parts.filter((p) => !p.music.bars) };
        expect(lanesOfPiece(free).lanes.find((l) => l.id === 'part-5')!.beats).toBe(3);
    });

    it('a tune that comes in a bar later is the same tune a bar later, on the stave and in sound', () => {
        const late = done(setEntry(EX, 'part-2', 4));
        const lane = lanesOfPiece(late).lanes[1];
        if (lane.content?.as !== 'stave') throw new Error('not a stave');
        expect(lane.content.tune.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats])).toEqual([[4, 1], [5, 2], [7, 2], [10, 2]]);
        expect(soundsOn(late, late.parts[1])).toEqual([4, 5, 7, 10]);
        expect(partAt(late, late.parts[1], 2)).toEqual({ state: 'waiting', words: 'waits to come in on beat 5' });
    });
});
