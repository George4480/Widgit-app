// The song an empty Ensemble page offers to look at (src/teach/arrangement-song.ts): "Mama don't allow", sixteen bars
// of four at 72, for four groups. The notes and the chords play its eight bars twice; the claps answer where the
// singing stops in the first verse and have then finished; the stamps wait eight bars and answer in the second.
//
// Here: that it is a piece like any other (its boards are the boards Create makes), where each part lies, what each is
// doing in state, in words and in sound, what its lanes show, and that its file reads back as it was written.
import { describe, expect, it } from 'vitest';
import { findingsOf, lengthOf, placementOf, stateAt, validateArrangement, type Arrangement, type Part } from '../../src/music/arrangement';
import { pieceFileName, readPiece, writePiece } from '../../src/music/arrangement-file';
import { lanesOfPiece, partAt, soundOf } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { placementWords, shownChoices, tonalProposals, tonalSaid } from '../../src/teach/arrangement-edit';
import { SONG_TEMPO, SONG_TITLE, VERSE_BEATS, songArrangement, songBoards, songTune } from '../../src/teach/arrangement-song';
import { REST_CARD } from '../../src/teach/lanes';
import { cardBoard, staveBoard, tuneOfSteps } from '../e2e/support/boards';

const SONG = songArrangement();
const [NOTES, CHORDS, CLAPS, STAMPS] = SONG.parts;
/** A beat at 72, and where the piece starts: after its count-in of four. */
const BEAT = 60 / SONG_TEMPO, START = 4 * BEAT;
/** The beats (from 0, the piece's first) a part's sounds fall on. */
const soundsOn = (arr: Arrangement, part: Part): number[] => soundOf(arr, { only: part.id }).sounds.map((h) => Math.round(((h.at - START) / BEAT) * 1000) / 1000);
/** Both verses of what falls on these beats of one. */
const twice = (beats: readonly number[]): number[] => [...beats, ...beats.map((b) => b + VERSE_BEATS)];

// One verse, bar by bar. The answers come on beats two and three of the bars where the singing stops (two, four, eight).
const SUNG = ['shh', 'shh', 'shh', 'shh'], ANSWER = ['shh', 'beet', 'beet', 'shh'];
const VERSE_CARDS = [SUNG, ANSWER, SUNG, ANSWER, SUNG, SUNG, SUNG, ANSWER].flat();
const ANSWERED_ON = [5, 6, 13, 14, 29, 30];

describe('the song is a piece like any other', () => {
    it('the model takes it: sixteen bars of four at 72, with a count-in of four and the beat', () => {
        expect(validateArrangement(SONG)).toEqual([]);
        expect(SONG).toMatchObject({ id: 'example-song', title: "Mama don't allow", tempo: 72, countIn: 4, time: 4, beat: true });
        expect([SONG_TITLE, SONG_TEMPO, VERSE_BEATS]).toEqual(["Mama don't allow", 72, 32]);
        expect(lengthOf(SONG)).toBe(64);
        expect(SONG.parts.map((p) => [p.id, p.name, p.entry.at, p.entry.whenShorter, p.entry.times])).toEqual([
            ['part-1', 'Notes', 0, 'ostinato', undefined], ['part-2', 'Chords', 0, 'ostinato', undefined], ['part-3', 'Claps', 0, 'once', undefined], ['part-4', 'Stamps', 32, 'once', undefined],
        ]);
        expect(songArrangement('piece-xyz')).toEqual({ ...SONG, id: 'piece-xyz' });
    });

    it('its boards are the boards Create makes from the same cards and the same notes', () => {
        const boards = songBoards();
        expect(boards.claps).toEqual(cardBoard('x.json', 'rhythm', VERSE_CARDS.map((c) => [c]), { title: 'Claps', tempo: 72, instrument: 'clap' }).music);
        expect(boards.stamps).toEqual(cardBoard('x.json', 'rhythm', VERSE_CARDS.map((c) => [c]), { title: 'Stamps', tempo: 72, instrument: 'drum' }).music);
        expect(boards.chords).toEqual(cardBoard('x.json', 'pitch', [['do', 4], ['do', 4], ['do', 4], ['sol', 4], ['do', 2], ['do', 2], ['fa', 2], ['fa', 2], ['sol', 4], ['do', 4]], { title: 'Chords', tempo: 72 }).music);
        // On the stave, from its bottom line: G is 2, E is 0, D is -1 and middle C is -2.
        const line = (last: number): (readonly [number | null, number])[] => [[2, 2], [2, 1], [0, 1], [last, 1], [null, 1], [null, 1], [null, 1]];
        const written = tuneOfSteps([...line(-2), ...line(-1), ...Array.from({ length: 8 }, () => [null, 1] as const), ...line(-2)]);
        expect(songTune()).toEqual(written);
        const board = staveBoard('x.json', written, { tempo: 72, sound: 'xylophone' }).music;
        expect(boards.notes).toEqual({ ...board, definition: { ...board.definition, title: 'Notes' } });
    });

    it('each part is its board, whole: a verse of thirty-two beats, heard on its own sound', () => {
        const boards = songBoards();
        expect(SONG.parts.map((p) => p.music.definition)).toEqual([boards.notes.definition, boards.chords.definition, boards.claps.definition, boards.stamps.definition]);
        expect(SONG.parts.map((p) => [p.music.kind, p.sound.voice, p.shown.as])).toEqual([['pitch', 'xylophone', 'stave'], ['pitch', 'bell', 'cards'], ['rhythm', 'clap', 'cards'], ['rhythm', 'drum', 'line']]);
        for (const p of SONG.parts) expect(p.music.definition.events.reduce((sum, e) => sum + e.beats, 0), p.name).toBe(32);
        // The notes as scale points of C: G, G, E, then C or D, and rests; the chords' roots: do, sol and fa.
        const points = (p: Part) => p.music.definition.events.map((e) => ('degree' in e ? `${e.degree ?? '-'}:${e.beats}` : ''));
        const line = (last: number) => ['5:2', '5:1', '3:1', `${last}:1`, '-:1', '-:1', '-:1'];
        expect(points(NOTES)).toEqual([...line(1), ...line(2), ...Array(8).fill('-:1'), ...line(1)]);
        expect(points(CHORDS)).toEqual(['1:4', '1:4', '1:4', '5:4', '1:2', '1:2', '4:2', '4:2', '5:4', '1:4']);
        expect(NOTES.music.definition).toMatchObject({ tonic: 60, beatsPerBar: 4, tempo: 72 });
        expect(CHORDS.music.definition).toMatchObject({ tonic: 60, tempo: 72 });
        expect(CLAPS.music.definition).not.toHaveProperty('tonic');
    });

    it('both tunes are in C: nothing is found against it, and no key is offered to try', () => {
        expect(findingsOf(SONG)).toEqual([]);
        expect(tonalProposals(SONG)).toEqual([]);
        expect([tonalSaid(NOTES), tonalSaid(CHORDS), tonalSaid(CLAPS)]).toEqual(['in C major', 'in C', null]);
    });
});

describe('the song, verse by verse', () => {
    it('where each part lies: the notes and the chords twice through, the claps in the first verse, the stamps in the second', () => {
        expect(placementOf(SONG, NOTES)).toEqual({ from: 0, to: 64, repeats: [32] });
        expect(placementOf(SONG, CHORDS)).toEqual({ from: 0, to: 64, repeats: [32] });
        expect(placementOf(SONG, CLAPS)).toEqual({ from: 0, to: 32, repeats: [] });
        expect(placementOf(SONG, STAMPS)).toEqual({ from: 32, to: 64, repeats: [] });
        expect(SONG.parts.map((p) => placementWords(SONG, p))).toEqual([
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 16, beat 4 (64 beats).',
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 16, beat 4 (64 beats).',
            'Played once, from bar 1, beat 1 to bar 8, beat 4.',
            'Played once, from bar 9, beat 1 to bar 16, beat 4.',
        ]);
    });

    it('what each is doing: the stamps wait through the first verse, the claps have finished in the second', () => {
        const states = (part: Part) => [0, 31, 32, 63].map((b) => stateAt(SONG, part, b));
        expect(states(NOTES)).toEqual(['playing', 'playing', 'playing', 'playing']);
        expect(states(CHORDS)).toEqual(['playing', 'playing', 'playing', 'playing']);
        expect(states(CLAPS)).toEqual(['playing', 'playing', 'ended', 'ended']);
        expect(states(STAMPS)).toEqual(['waiting', 'waiting', 'playing', 'playing']);
    });

    it('in words, for whoever cannot see the lanes', () => {
        const words = (b: number) => SONG.parts.map((p) => partAt(SONG, p, b).words);
        expect(words(-1)).toEqual(['starts on beat 1', 'starts on beat 1', 'starts on beat 1', 'comes in on beat 33']);
        expect(words(0)).toEqual(['G, held 2 beats (beat 1 of 2)', 'Do, held 4 beats (beat 1 of 4)', 'a rest', 'waits to come in on beat 33']);
        // Bar two, beat two: the singing has stopped, and the claps answer.
        expect(words(5)).toEqual(['a rest', 'Do, held 4 beats (beat 2 of 4)', 'Beet', 'waits to come in on beat 33']);
        // Bar five: the notes rest, the chord is struck twice in the bar.
        expect(words(18)).toEqual(['a rest', 'Do, held 2 beats (beat 1 of 2)', 'a rest', 'waits to come in on beat 33']);
        // The second verse, bar ten, beat two: the stamps answer where the claps did.
        expect(words(37)).toEqual(['a rest', 'Do, held 4 beats (beat 2 of 4)', 'has finished', 'a crotchet']);
    });

    it('in sound: the notes and the chords twice, struck where they are written', () => {
        expect(soundsOn(SONG, NOTES)).toEqual(twice([0, 2, 3, 4, 8, 10, 11, 12, 24, 26, 27, 28]));
        expect(soundsOn(SONG, CHORDS)).toEqual(twice([0, 4, 8, 12, 16, 18, 20, 22, 24, 28]));
    });

    it('in sound: two claps in bars two, four and eight and nowhere else; the stamps the same, a verse later', () => {
        expect(soundsOn(SONG, CLAPS)).toEqual(ANSWERED_ON);
        expect(soundsOn(SONG, STAMPS)).toEqual(ANSWERED_ON.map((b) => b + 32));
        // No answer falls on a beat the notes are struck on: the groups take turns.
        expect(soundsOn(SONG, NOTES).filter((b) => twice(ANSWERED_ON).includes(b))).toEqual([]);
    });

    it('the beat: four clicks of count-in and one for each of the sixty-four beats', () => {
        const { clicks, sounds } = soundOf(SONG);
        expect(clicks).toHaveLength(4 + 64);
        expect(clicks.map((c) => Math.round(c.at / BEAT))).toEqual(Array.from({ length: 68 }, (_, i) => i));
        expect(sounds).toHaveLength(24 + 20 + 6 + 6);
    });
});

describe('the song\'s lanes', () => {
    const lanes = lanesOfPiece(SONG).lanes;

    it('a lane for each part, in the parts\' order: the stave, the bells, the fruit, and a line', () => {
        expect(lanesOfPiece(SONG)).toMatchObject({ time: 4, beats: 64 });
        expect(lanes.map((l) => [l.id, l.name, l.section, l.content?.as])).toEqual([
            ['part-1', 'Notes', 'notation', 'stave'], ['part-2', 'Chords', 'pitch', 'cards'], ['part-3', 'Claps', 'rhythm', 'cards'], ['part-4', 'Stamps', 'rhythm', 'line'],
        ]);
        expect(lanes.map((l) => l.placement)).toEqual(SONG.parts.map((p) => placementOf(SONG, p)));
    });

    it('the chords are bells that say their lengths; the claps are the fruit and the Shh of their own board, and nothing after it', () => {
        const chords = lanes[1].content!, claps = lanes[2].content!;
        if (chords.as !== 'cards' || claps.as !== 'cards') throw new Error('not cards');
        expect(chords.items.slice(0, 10).map((i) => [i.at, i.beats, i.card])).toEqual([[0, 4, 'do'], [4, 4, 'do'], [8, 4, 'do'], [12, 4, 'sol'], [16, 2, 'do'], [18, 2, 'do'], [20, 2, 'fa'], [22, 2, 'fa'], [24, 4, 'sol'], [28, 4, 'do']]);
        expect(chords.items).toHaveLength(20);
        expect(chords.items.slice(10).map((i) => [i.at - 32, i.beats, i.card, i.event?.pass])).toEqual(chords.items.slice(0, 10).map((i) => [i.at, i.beats, i.card, 1]));
        expect(chords.lengths).toBe(true);
        expect(claps.items.map((i) => i.card === REST_CARD ? 'shh' : i.card)).toEqual(VERSE_CARDS);
        expect(claps.items.every((i, at) => i.at === at && i.beats === 1)).toBe(true);
    });

    it('the stamps are written on one line for a hand drum, from bar nine: a crotchet to each stamp', () => {
        const stamps = lanes[3].content!;
        if (stamps.as !== 'line') throw new Error('not a line');
        expect(stamps.plays).toBe('Hand drum');
        expect(stamps.rhythm.time).toBe(4);
        expect(stamps.rhythm.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats])).toEqual(ANSWERED_ON.map((b) => [b + 32, 1]));
        expect(stamps.rhythm.notes.some((n) => n.at < 32)).toBe(false);
    });

    it('the notes on the stave are the notes as written, twice: a minim, two crotchets and a crotchet in the next bar', () => {
        const notes = lanes[0].content!;
        if (notes.as !== 'stave') throw new Error('not a stave');
        expect(notes.tune.time).toBe(4);
        const verse = [[0, 2, 2], [2, 1, 2], [3, 1, 0], [4, 1, -2], [8, 2, 2], [10, 1, 2], [11, 1, 0], [12, 1, -1], [24, 2, 2], [26, 1, 2], [27, 1, 0], [28, 1, -2]];
        expect(notes.tune.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats, n.step])).toEqual([...verse, ...verse.map(([at, beats, step]) => [at + 32, beats, step])]);
    });

    it('each part may be shown the other ways its music has the cards for', () => {
        const ways = (p: Part) => shownChoices(SONG, p).map((c) => c.label);
        expect(ways(NOTES)).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Stave cards']);
        expect(ways(CHORDS)).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Written note cards', 'Stave cards']);
        expect(ways(CLAPS)).toEqual(['Notes on a line', 'Syllables', 'Fruit characters']);
        expect(ways(STAMPS)).toEqual(['Notes on a line', 'Syllables', 'Fruit characters']);
    });
});

describe('the song as a file, and beside the piece the tests are run on', () => {
    it('it is written and read back as the piece it was, under its own name', () => {
        const text = writePiece(SONG, '2026-12-31T00:00:00.000Z');
        const read = readPiece(text);
        expect(read.ok === true && read.piece).toEqual(SONG);
        expect(pieceFileName(SONG)).toBe("Mama don't allow.seesong-piece.json");
    });

    it('the piece the tests are run on is as it was: eight beats at 80, under its own name', () => {
        const demo = demoArrangement();
        expect([demo.title, demo.tempo, lengthOf(demo), demo.parts.map((p) => p.name)]).toEqual(['Example piece', 80, 8, ['Drum', 'Tune', 'Bells', 'Fruit']]);
        expect(demo.parts.map((p) => p.music.definition.tempo)).toEqual([80, 80, 80, 80]);
    });
});
