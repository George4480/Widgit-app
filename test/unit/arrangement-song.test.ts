// The song an empty Ensemble page offers to look at (src/teach/arrangement-song.ts): "Mama don't allow", sixteen bars
// of four at 72, for five groups. The melody, its long notes and the chords go through its eight bars twice; the claps
// answer where the singing stops in the first verse and have then finished; the stamps wait eight bars and answer in the
// second. The melody is semiquavers and quavers: a tune with broken beats (test/unit/broken-beats.test.ts has the rules).
//
// Here: that it is a piece like any other (its boards are the boards Create makes), where each part lies, what each is
// doing in state, in words and in sound, what its lanes show, and that its file reads back as it was written.
import { describe, expect, it } from 'vitest';
import { findingsOf, lengthOf, placementOf, stateAt, validateArrangement, type Arrangement, type Part } from '../../src/music/arrangement';
import { pieceFileName, readPiece, writePiece } from '../../src/music/arrangement-file';
import { lanesOfPiece, mixOf, mixerOf, mixing, partAt, soundOf, type Sounds } from '../../src/teach/arrangement';
import { SAMPLE_RATE, samplesInto, samplesOf, type Voice } from '../../src/audio/synth';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { LOUDNESS, loudnessOf, placementWords, shownChoices, tonalProposals, tonalSaid } from '../../src/teach/arrangement-edit';
import { SONG_TEMPO, SONG_TITLE, VERSE_BEATS, songArrangement, songBoards, songMelody, songTune } from '../../src/teach/arrangement-song';
import { isBroken, quarters } from '../../src/music/pitch';
import { REST_CARD } from '../../src/teach/lanes';
import { cardBoard, staveBoard, tuneOfSteps } from '../e2e/support/boards';

const SONG = songArrangement();
const [MELODY, NOTES, CHORDS, CLAPS, STAMPS] = SONG.parts;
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

/**
 * The melody as it is written, read off the page of music it was written out from, beat by beat: each note its scale point
 * (a flat one with b before it) and how many quarters of a beat it lasts, "~" where it is held over from the beat before,
 * and "-" a silence.
 */
const LINE = ['5:1 5:1 5:1 5:1', '5:2 5:2', '5:1 5:2 5:1', '~5:1 5:1 3:2'], BAR_OF_REST = ['-:4', '-:4', '-:4'];
const MELODY_BEATS = [
    ...LINE, '1:2 -:2', ...BAR_OF_REST,
    ...LINE, '2:2 -:2', '-:4', '-:4', '-:2 5:2',
    '1:2 3:2', '5:2 6:2', 'b7:1 b7:1 6:1 6:1', '5:1 -:1 1:2',
    'b3:1 1:1 b3:2', 'b3:2 1:2', 'b5:1 b5:1 b3:2', '1:2 -:2',
    ...LINE, '1:2 -:2', ...BAR_OF_REST,
];

describe('the song is a piece like any other', () => {
    it('the model takes it: sixteen bars of four at 72, with a count-in of four and the beat', () => {
        expect(validateArrangement(SONG)).toEqual([]);
        expect(SONG).toMatchObject({ id: 'example-song', title: "Mama don't allow", tempo: 72, countIn: 4, time: 4, beat: true });
        expect([SONG_TITLE, SONG_TEMPO, VERSE_BEATS]).toEqual(["Mama don't allow", 72, 32]);
        expect(lengthOf(SONG)).toBe(64);
        expect(SONG.parts.map((p) => [p.id, p.name, p.entry.at, p.entry.whenShorter, p.entry.times])).toEqual([
            ['part-1', 'Melody', 0, 'ostinato', undefined], ['part-2', 'Notes', 0, 'ostinato', undefined], ['part-3', 'Chords', 0, 'ostinato', undefined],
            ['part-4', 'Claps', 0, 'once', undefined], ['part-5', 'Stamps', 32, 'once', undefined],
        ]);
        expect(songArrangement('piece-xyz')).toEqual({ ...SONG, id: 'piece-xyz' });
        // It has a tune with broken beats in it, so an older build is told that it is newer, and not that it is damaged.
        expect(SONG.version).toBe(3);
    });

    it('the melody is the one that is sung, note for note', () => {
        const said: string[] = [];
        for (const e of songMelody().events) {
            if (!isBroken(e)) { for (let b = 0; b < e.beats; b++) said.push('-:4'); continue; }
            for (let b = 0; b < e.beats; b++) {
                const start = 4 * b, end = start + 4, out: string[] = [];
                let at = start;
                for (const n of e.notes) {
                    const from = Math.max(quarters(n.at), start), to = Math.min(quarters(n.at) + quarters(n.lasts), end);
                    if (from >= to) continue;
                    if (from > at) out.push(`-:${from - at}`);
                    out.push(`${quarters(n.at) < start ? '~' : ''}${n.alter === -1 ? 'b' : ''}${n.degree}:${to - from}`);
                    at = to;
                }
                if (at < end) out.push(`-:${end - at}`);
                said.push(out.join(' '));
            }
        }
        expect(said).toEqual(MELODY_BEATS);
        expect(MELODY.music).toEqual({ kind: 'pitch', definition: songMelody(), bars: true, tonal: 'key' });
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
        const board = staveBoard('x.json', written, { tempo: 72, sound: 'organ' }).music;
        expect(boards.notes).toEqual({ ...board, definition: { ...board.definition, title: 'Notes' } });
    });

    it('each part is its board, whole: a verse of thirty-two beats, heard on its own sound', () => {
        const boards = songBoards();
        expect(SONG.parts.slice(1).map((p) => p.music.definition)).toEqual([boards.notes.definition, boards.chords.definition, boards.claps.definition, boards.stamps.definition]);
        // The melody is of no board: nothing here writes one like it yet.
        expect(SONG.parts.map((p) => p.from?.title ?? null)).toEqual([null, 'Notes', 'Chords', 'Claps', 'Stamps']);
        expect(SONG.parts.map((p) => [p.music.kind, p.sound.voice, p.shown.as])).toEqual([['pitch', 'xylophone', 'stave'], ['pitch', 'organ', 'stave'], ['pitch', 'bell', 'cards'], ['rhythm', 'clap', 'cards'], ['rhythm', 'drum', 'line']]);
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

    it('its tunes are all in C: nothing is found against it, and no key is offered to try', () => {
        expect(findingsOf(SONG)).toEqual([]);
        expect(tonalProposals(SONG)).toEqual([]);
        expect([tonalSaid(MELODY), tonalSaid(NOTES), tonalSaid(CHORDS), tonalSaid(CLAPS)]).toEqual(['in C major', 'in C major', 'in C', null]);
    });
});

describe('the song, verse by verse', () => {
    it('where each part lies: the melody, the notes and the chords twice through, the claps in the first verse, the stamps in the second', () => {
        expect(placementOf(SONG, MELODY)).toEqual({ from: 0, to: 64, repeats: [32] });
        expect(placementOf(SONG, NOTES)).toEqual({ from: 0, to: 64, repeats: [32] });
        expect(placementOf(SONG, CHORDS)).toEqual({ from: 0, to: 64, repeats: [32] });
        expect(placementOf(SONG, CLAPS)).toEqual({ from: 0, to: 32, repeats: [] });
        expect(placementOf(SONG, STAMPS)).toEqual({ from: 32, to: 64, repeats: [] });
        expect(SONG.parts.map((p) => placementWords(SONG, p))).toEqual([
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 16, beat 4 (64 beats).',
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 16, beat 4 (64 beats).',
            'Repeats until the piece ends: played twice, from bar 1, beat 1 to bar 16, beat 4 (64 beats).',
            'Played once, from bar 1, beat 1 to bar 8, beat 4.',
            'Played once, from bar 9, beat 1 to bar 16, beat 4.',
        ]);
    });

    it('what each is doing: the stamps wait through the first verse, the claps have finished in the second', () => {
        const states = (part: Part) => [0, 31, 32, 63].map((b) => stateAt(SONG, part, b));
        expect(states(MELODY)).toEqual(['playing', 'playing', 'playing', 'playing']);
        expect(states(NOTES)).toEqual(['playing', 'playing', 'playing', 'playing']);
        expect(states(CHORDS)).toEqual(['playing', 'playing', 'playing', 'playing']);
        expect(states(CLAPS)).toEqual(['playing', 'playing', 'ended', 'ended']);
        expect(states(STAMPS)).toEqual(['waiting', 'waiting', 'playing', 'playing']);
    });

    it('in words, for whoever cannot see the lanes', () => {
        const words = (b: number) => SONG.parts.map((p) => partAt(SONG, p, b).words);
        expect(words(-1)).toEqual(['starts on beat 1', 'starts on beat 1', 'starts on beat 1', 'starts on beat 1', 'comes in on beat 33']);
        expect(words(0)).toEqual(['G, G, G, G', 'G, held 2 beats (beat 1 of 2)', 'Do, held 4 beats (beat 1 of 4)', 'a rest', 'waits to come in on beat 33']);
        // The melody's fourth beat: a note held over from the third, and what is sung after it.
        expect(partAt(SONG, MELODY, 3).words).toBe('G (held on), G, E');
        // Bar two, beat two: the singing has stopped, and the claps answer.
        expect(words(5)).toEqual(['a rest', 'a rest', 'Do, held 4 beats (beat 2 of 4)', 'Beet', 'waits to come in on beat 33']);
        // Bar five: the notes rest, the chord is struck twice in the bar, and the melody has its flat.
        expect(words(18)).toEqual(['B♭, B♭, A, A', 'a rest', 'Do, held 2 beats (beat 1 of 2)', 'a rest', 'waits to come in on beat 33']);
        expect(partAt(SONG, MELODY, 19).words).toBe('G, a rest, C');
        // The second verse, bar ten, beat two: the stamps answer where the claps did.
        expect(words(37)).toEqual(['a rest', 'a rest', 'Do, held 4 beats (beat 2 of 4)', 'has finished', 'a crotchet']);
    });

    it('in sound: the notes and the chords twice, struck where they are written', () => {
        expect(soundsOn(SONG, NOTES)).toEqual(twice([0, 2, 3, 4, 8, 10, 11, 12, 24, 26, 27, 28]));
        expect(soundsOn(SONG, CHORDS)).toEqual(twice([0, 4, 8, 12, 16, 18, 20, 22, 24, 28]));
    });

    it('in sound: the melody twice, each of its notes on its own quarter of the beat, and a note held over a beat struck once', () => {
        const line = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.25, 2.75, 3.25, 3.5, 4];
        expect(soundsOn(SONG, MELODY)).toEqual(twice([
            ...line, ...line.map((b) => b + 8), 15.5,
            16, 16.5, 17, 17.5, 18, 18.25, 18.5, 18.75, 19, 19.5,
            20, 20.25, 20.5, 21, 21.5, 22, 22.25, 22.5, 23,
            ...line.map((b) => b + 24),
        ]));
    });

    it('in sound: two claps in bars two, four and eight and nowhere else; the stamps the same, a verse later', () => {
        expect(soundsOn(SONG, CLAPS)).toEqual(ANSWERED_ON);
        expect(soundsOn(SONG, STAMPS)).toEqual(ANSWERED_ON.map((b) => b + 32));
        // No answer falls on a beat the melody or its notes are struck in: the groups take turns.
        for (const part of [MELODY, NOTES]) expect(soundsOn(SONG, part).filter((b) => twice(ANSWERED_ON).includes(Math.floor(b))), part.name).toEqual([]);
    });

    it('in sound: the melody is over the rest: where it sings, it is louder than all the other parts together', () => {
        // The first verse, with no click: how strong the melody is in each beat, and everything but the melody.
        const mixer = mixerOf({ ...SONG, beat: false, countIn: 0 }), long = BEAT * SAMPLE_RATE;
        const strength = (samples: Float64Array): number[] => Array.from({ length: VERSE_BEATS }, (_, b) => {
            const of = samples.subarray(Math.round(b * long), Math.round((b + 1) * long));
            return Math.sqrt(of.reduce((sum, v) => sum + v * v, 0) / of.length);
        });
        const melody = strength(mixer.mix({ only: MELODY.id }).samples), rest = strength(mixer.mix({ without: MELODY.id }).samples);
        const sung = melody.flatMap((v, b) => (v > 0.02 ? [b] : []));
        expect(sung).toHaveLength(24);
        // But for the short note that ends the first line and the last: a quaver, over the bell struck with it and the note held under it.
        expect(sung.filter((b) => melody[b] <= rest[b])).toEqual([4, 28]);
        // As the page's own words for how loud each is.
        expect(SONG.parts.map(loudnessOf)).toEqual(['loud', 'quiet', 'medium', 'loud', 'loud']);
        for (const { sound } of SONG.parts) expect(LOUDNESS.map((l) => l.volume)).toContain(sound.volume);
    });

    it('the beat: four clicks of count-in and one for each of the sixty-four beats', () => {
        const { clicks, sounds } = soundOf(SONG);
        expect(clicks).toHaveLength(4 + 64);
        expect(clicks.map((c) => Math.round(c.at / BEAT))).toEqual(Array.from({ length: 68 }, (_, i) => i));
        expect(sounds).toHaveLength(2 * 56 + 24 + 20 + 6 + 6);
    });
});

describe('the song\'s lanes', () => {
    const lanes = lanesOfPiece(SONG).lanes;

    it('a lane for each part, in the parts\' order: two staves, the bells, the fruit, and a line', () => {
        expect(lanesOfPiece(SONG)).toMatchObject({ time: 4, beats: 64 });
        expect(lanes.map((l) => [l.id, l.name, l.section, l.content?.as])).toEqual([
            ['part-1', 'Melody', 'notation', 'stave'], ['part-2', 'Notes', 'notation', 'stave'], ['part-3', 'Chords', 'pitch', 'cards'], ['part-4', 'Claps', 'rhythm', 'cards'], ['part-5', 'Stamps', 'rhythm', 'line'],
        ]);
        expect(lanes.map((l) => l.placement)).toEqual(SONG.parts.map((p) => placementOf(SONG, p)));
    });

    it('the chords are bells that say their lengths; the claps are the fruit and the Shh of their own board, and nothing after it', () => {
        const chords = lanes[2].content!, claps = lanes[3].content!;
        if (chords.as !== 'cards' || claps.as !== 'cards') throw new Error('not cards');
        expect(chords.items.slice(0, 10).map((i) => [i.at, i.beats, i.card])).toEqual([[0, 4, 'do'], [4, 4, 'do'], [8, 4, 'do'], [12, 4, 'sol'], [16, 2, 'do'], [18, 2, 'do'], [20, 2, 'fa'], [22, 2, 'fa'], [24, 4, 'sol'], [28, 4, 'do']]);
        expect(chords.items).toHaveLength(20);
        expect(chords.items.slice(10).map((i) => [i.at - 32, i.beats, i.card, i.event?.pass])).toEqual(chords.items.slice(0, 10).map((i) => [i.at, i.beats, i.card, 1]));
        expect(chords.lengths).toBe(true);
        expect(claps.items.map((i) => i.card === REST_CARD ? 'shh' : i.card)).toEqual(VERSE_CARDS);
        expect(claps.items.every((i, at) => i.at === at && i.beats === 1)).toBe(true);
    });

    it('the stamps are written on one line for a hand drum, from bar nine: a crotchet to each stamp', () => {
        const stamps = lanes[4].content!;
        if (stamps.as !== 'line') throw new Error('not a line');
        expect(stamps.plays).toBe('Hand drum');
        expect(stamps.rhythm.time).toBe(4);
        expect(stamps.rhythm.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats])).toEqual(ANSWERED_ON.map((b) => [b + 32, 1]));
        expect(stamps.rhythm.notes.some((n) => n.at < 32)).toBe(false);
    });

    it('the notes on the stave are the notes as written, twice: a minim, two crotchets and a crotchet in the next bar', () => {
        const notes = lanes[1].content!;
        if (notes.as !== 'stave') throw new Error('not a stave');
        expect(notes.tune.time).toBe(4);
        const verse = [[0, 2, 2], [2, 1, 2], [3, 1, 0], [4, 1, -2], [8, 2, 2], [10, 1, 2], [11, 1, 0], [12, 1, -1], [24, 2, 2], [26, 1, 2], [27, 1, 0], [28, 1, -2]];
        expect(notes.tune.notes.filter((n) => n.step !== null).map((n) => [n.at, n.beats, n.step])).toEqual([...verse, ...verse.map(([at, beats, step]) => [at + 32, beats, step])]);
    });

    it('each part may be shown the other ways its music has the cards for', () => {
        const ways = (p: Part) => shownChoices(SONG, p).map((c) => c.label);
        // No card has the notes inside a beat of the melody.
        expect(ways(MELODY)).toEqual(['The stave']);
        expect(ways(NOTES)).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Stave cards']);
        expect(ways(CHORDS)).toEqual(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Written note cards', 'Stave cards']);
        expect(ways(CLAPS)).toEqual(['Notes on a line', 'Syllables', 'Fruit characters']);
        expect(ways(STAMPS)).toEqual(['Notes on a line', 'Syllables', 'Fruit characters']);
    });
});

// All of the song's sound worked out at once, in the press of Play, kept a slow device still for seconds. It is worked out a
// step at a time, before Play (src/ensemble/ahead.ts), and each of its sounds once.
describe('the song\'s sound, made a step at a time', () => {
    const WHOLE = mixerOf(SONG);
    const same = (a: Float64Array, b: Float64Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    /** What a run of steps gives on the way, and what it comes to. */
    function through<Y, T>(steps: Generator<Y, T, void>): { way: Y[]; last: T } {
        const way: Y[] = [];
        for (;;) {
            const step = steps.next();
            if (step.done === true) return { way, last: step.value };
            way.push(step.value);
        }
    }

    it('a sound that is struck again is the same sound, however long its note is; but the organ\'s, which has one for each length', () => {
        const sounds = (part: Part): number => new Set(soundOf(SONG, { only: part.id }).sounds.map((h) => h.voice)).size;
        // The melody's eight pitches; sol for two beats and for one, and do, re and mi; three bells; four claps that take turns; the drum.
        expect([MELODY, NOTES, CHORDS, CLAPS, STAMPS].map(sounds)).toEqual([8, 5, 3, 4, 1]);
        expect(WHOLE.sounds.made.size, 'with the beat\'s two clicks').toBe(23);
    });

    it('it is, to the last bit, what it is made at once; how much is done only grows; and no step is a great part of it', () => {
        const { way, last } = through(mixing(SONG)), mix = through(last.adding(null)), shares = way.map((step) => step.share);
        expect(same(mix.last.samples, mixOf(SONG).samples)).toBe(true);
        expect([last.master, last.seconds]).toEqual([WHOLE.master, WHOLE.seconds]);
        expect(shares[0]).toBe(0);
        const more = shares.slice(1).map((share, i) => share - shares[i]);
        expect(Math.min(...more)).toBeGreaterThan(0);
        expect(Math.max(...more)).toBeLessThan(0.05);
        // What is left by then is the mix of what is heard.
        expect(1 - shares.at(-1)!).toBeGreaterThan(0.02);
        expect(1 - shares.at(-1)!).toBeLessThan(0.2);
        expect(mix.way.length, 'and that is in steps too').toBeGreaterThan(3);
    });

    it('after a change only the sounds that are new to it are worked out, and it is what it would be made anew', () => {
        const changed = (arr: Arrangement): number => {
            const next = mixerOf(arr, WHOLE.sounds);
            expect(same(next.mix().samples, mixOf(arr).samples)).toBe(true);
            expect(next.sounds.made.size, 'and no sound is kept that it has not').toBe(mixerOf(arr).sounds.made.size);
            return [...next.sounds.made].filter(([voice, own]) => WHOLE.sounds.made.get(voice) !== own).length;
        };
        expect(changed({ ...SONG, title: 'The same song' })).toBe(0);
        expect(changed({ ...SONG, parts: SONG.parts.map((p) => (p === MELODY ? { ...p, sound: { ...p.sound, volume: LOUDNESS[2].volume } } : p)) })).toBe(0);
        expect(changed({ ...SONG, parts: SONG.parts.filter((p) => p !== MELODY) })).toBe(0);
        expect(changed({ ...SONG, tempo: 90 }), 'the organ holds its notes for less time').toBe(5);
    });

    it('a change before all of them are there has those that are', () => {
        const steps = mixing(SONG);
        let sounds: Sounds = steps.next().value.sounds;
        for (let i = 0; i < 12; i++) sounds = steps.next().value.sounds;
        const had = new Map(sounds.made);
        expect([had.size > 0, had.size < 23]).toEqual([true, true]);
        const next = mixerOf({ ...SONG, title: 'The same song' }, sounds);
        expect([...had].every(([voice, own]) => next.sounds.made.get(voice) === own)).toBe(true);
        expect(same(next.mix().samples, WHOLE.mix().samples)).toBe(true);
    });

    it('no sound is there to be had before the whole of it is: a change just then would keep what there was, with silence after it', () => {
        // (Looked at as each step is done, and copied: what is there once all of them are would always be whole.)
        const first = new Map<Voice, Float64Array>(), steps = mixing(SONG);
        for (let step = steps.next(); step.done !== true; step = steps.next()) {
            for (const [voice, own] of step.value.sounds.made) if (!first.has(voice)) first.set(voice, own.slice());
        }
        expect(first.size).toBe(23);
        for (const [voice, own] of first) expect(same(own, WHOLE.sounds.made.get(voice) ?? samplesOf(voice))).toBe(true);
    });

    it('a sound worked out in several goes is the sound worked out in one', () => {
        for (const [voice, own] of WHOLE.sounds.made) {
            const out = new Float64Array(own.length), most = 10_007;
            for (let from = 0; from < out.length; from += most) samplesInto(out, voice, from, from + most);
            expect([same(out, own), same(samplesOf(voice), own)]).toEqual([true, true]);
        }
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
