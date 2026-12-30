// What a piece of several parts is (src/music/arrangement.ts): the check a file's arrangement is given, the parts on one
// timeline (each coming in and ending where it does, once, as an ostinato or resting to the end), the beat in seconds,
// what is heard, and what a teacher is told. No board, no card and no sound is used here: the parts are written out.
import { describe, expect, it } from 'vitest';
import {
    ARRANGEMENT_LIMITS, ARRANGEMENT_VERSION, ArrangementError, findingsOf, lastEndOf, lengthOf, levelsOf, ownBeats, parseArrangement, placedEvents, scheduleOf, stateAt, timedEvents,
    validateArrangement, versionOf, type Arrangement, type Part, type PartMusic, type WhenShorter,
} from '../../src/music/arrangement';
import type { PitchDefinition } from '../../src/music/pitch';
import type { Fraction, RhythmDefinition } from '../../src/music/rhythm';

// ---- Parts written out ----

/** A rhythm from [beats, onsets] events, as a board of rhythm cards keeps one: "4 beats in a bar", which nobody chose. */
const rhythmOf = (events: [number, Fraction[]][]): RhythmDefinition => ({
    version: 1, id: 'my-board', title: 'A rhythm', tempo: 100, beatsPerBar: 4, countIn: 4,
    events: events.map(([beats, onsets], i) => ({ id: `card-${i + 1}`, beats, onsets })),
});
/** A tune from [degree or null, octave, beats] events, do on `tonic`. */
const tuneOf = (tonic: number, beatsPerBar: number, events: [number | null, number, number][]): PitchDefinition => ({
    version: 1, id: 'my-board', title: 'A tune', tempo: 60, beatsPerBar, countIn: 4, tonic,
    events: events.map(([degree, octave, beats], i) => ({ id: `note-${i + 1}`, degree, octave, beats })),
});
const ON: Fraction[] = [[0, 1]];
const rhythm = (events: [number, Fraction[]][]): PartMusic => ({ kind: 'rhythm', definition: rhythmOf(events), bars: false });
const bells = (tonic: number, events: [number | null, number, number][]): PartMusic => ({ kind: 'pitch', definition: tuneOf(tonic, 4, events), bars: false, tonal: 'do' });
const written = (time: number, tonic: number, events: [number | null, number, number][]): PartMusic => ({ kind: 'pitch', definition: tuneOf(tonic, time, events), bars: true, tonal: 'key' });

const part = (id: string, music: PartMusic, at = 0, whenShorter: WhenShorter = 'once', over: Partial<Part> = {}): Part => ({
    id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}`, music, from: null,
    entry: { at, whenShorter },
    sound: { voice: music.kind === 'rhythm' ? 'clap' : 'bell', volume: 100, muted: false, solo: false },
    shown: music.kind === 'rhythm' ? { as: 'cards', set: 'syllables' } : { as: 'cards', set: 'pitch' },
    ...over,
});
const piece = (parts: Part[], over: Partial<Arrangement> = {}): Arrangement => ({ version: 1, id: 'piece', title: 'A piece', tempo: 80, countIn: 4, time: null, beat: true, parts, ...over });

/** ta, ta-di, ta-a: four beats. */
const DRUM = rhythm([[1, ON], [1, [[0, 1], [1, 2]]], [2, ON]]);
/** do for two beats, sol for two, in the key of C. */
const BELLS = bells(60, [[1, 0, 2], [5, 0, 2]]);
/** Two bars of 4/4 in G: G4, A4 (two beats), F sharp 4 (two beats, over the bar line), a rest, G4 (two beats). */
const TUNE = written(4, 55, [[1, 1, 1], [2, 1, 2], [7, 0, 2], [null, 0, 1], [1, 1, 2]]);

/** The problems of a value, as "path: message" lines. */
const said = (raw: unknown): string[] => validateArrangement(raw).map((p) => `${p.path}: ${p.message}`);
/** A copy that can be spoiled. */
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
type Loose = Record<string, any>;
/** The band's piece with one thing changed. */
const spoiled = (change: (a: Loose) => void): unknown => { const a = copy(BAND) as Loose; change(a); return a; };

/** A drum pattern again and again, the tune once, and the bells coming in at the second bar. */
const BAND = piece([part('drum', DRUM, 0, 'ostinato'), part('tune', TUNE, 0, 'once', { shown: { as: 'stave', colours: false, names: true } }), part('bells', BELLS, 4)], { time: 4 });

describe('an arrangement is checked whole, as a file found on a disk has to be', () => {
    it('the band\'s piece is one, and comes back from text as it went', () => {
        expect(said(BAND)).toEqual([]);
        expect(parseArrangement(JSON.parse(JSON.stringify(BAND)))).toEqual(BAND);
    });

    it('what is not one is refused with everything wrong with it', () => {
        expect(said(null)).toEqual([': An arrangement is an object.']);
        expect(said([])).toEqual([': An arrangement is an object.']);
        expect(() => parseArrangement({})).toThrow(ArrangementError);
        const all = said({ version: 3, id: 'Not A Name', title: ' ', tempo: 39, countIn: 9, time: 0, beat: 'yes', parts: [], lanes: 3 });
        expect(all).toEqual([
            'lanes: is not a part of an arrangement.',
            'version: must be a whole number from 1 to 2.',
            'id: must be lower-case words joined by hyphens, up to 64 characters.',
            'title: must be some words, up to 120 characters.',
            'tempo: must be a whole number of beats a minute from 40 to 160.',
            'countIn: must be a whole number of beats from 0 to 8.',
            'time: must be a whole number of beats in a bar from 1 to 8, or null for a piece with no bars.',
            'beat: must be true or false.',
            'parts: must list at least one part.',
        ]);
    });

    it('its time is a whole number of beats in a bar, or null: a piece need not have bars', () => {
        for (const time of [9, 2.5, 'four', undefined]) expect(said(spoiled((a) => { a.time = time; })), String(time)).toContain('time: must be a whole number of beats in a bar from 1 to 8, or null for a piece with no bars.');
        expect(said(piece([part('drum', DRUM), part('bells', BELLS)]))).toEqual([]);
        expect(said(piece([part('drum', DRUM), part('bells', BELLS)], { time: 3 }))).toEqual([]);
    });

    it('it has from one part to sixteen, each an object, each with a name of its own that lasts', () => {
        expect(said(spoiled((a) => { a.parts = 'drum'; }))).toEqual(['parts: must list at least one part.']);
        const many = Array.from({ length: ARRANGEMENT_LIMITS.parts.max + 1 }, (_, i) => part(`p${i}`, DRUM));
        expect(said(piece(many))).toEqual(['parts: can hold at most 16 parts.']);
        expect(said(piece(many.slice(1)))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[1] = 'tune'; }))).toEqual(['parts[1]: must be an object.']);
        expect(said(spoiled((a) => { a.parts[2].id = 'drum'; }))).toEqual(['parts[2].id: is used by an earlier part (drum).']);
        expect(said(spoiled((a) => { a.parts[0].id = 'Drum 1'; a.parts[0].name = ''; a.parts[0].lane = 0; }))).toEqual([
            'parts[0].lane: is not a part of a part.',
            'parts[0].id: must be lower-case words joined by hyphens, up to 64 characters.',
            'parts[0].name: must be some words, up to 60 characters.',
        ]);
        // A list with a hole in it (built in code; text cannot hold one) is refused, not read past.
        const holed = copy(BAND) as Loose;
        delete holed.parts[1];
        expect(said(holed)).toEqual(['parts[1]: must be an object.']);
    });

    it('a part\'s music is checked as a rhythm or a tune is, and the fault is said where it is', () => {
        expect(said(spoiled((a) => { a.parts[0].music = { kind: 'song' }; }))).toEqual(['parts[0].music: must be a rhythm or a tune.']);
        expect(said(spoiled((a) => { a.parts[0].music.definition.events[1].beats = 5; }))).toEqual(['parts[0].music.definition.events[1].beats: must be a whole number of beats from 1 to 4.']);
        expect(said(spoiled((a) => { a.parts[1].music.definition.events[0].degree = 8; }))).toEqual(['parts[1].music.definition.events[0].degree: must be a whole number from 1 (do) to 7 (ti), or null for a rest.']);
        expect(said(spoiled((a) => { a.parts[1].music.definition = 'G A F sharp'; }))).toEqual(['parts[1].music.definition: A tune is an object.']);
        expect(said(spoiled((a) => { a.parts[1].music.bars = 'yes'; delete a.parts[1].music.tonal; }))).toEqual([
            'parts[1].music.bars: must be true (it is written in bars) or false.',
            'parts[1].music.tonal: must be "key" (the key it is written in), "do" (scale points, in the key they are heard in) or "written" (pitches with no do).',
        ]);
        expect(said(spoiled((a) => { a.parts[1].music.words = []; }))).toEqual(['parts[1].music.words: is not a part of a part\'s music.']);
    });

    it('a rhythm is given no tonic: one that says it has a key is refused', () => {
        expect(said(spoiled((a) => { a.parts[0].music.tonal = 'do'; }))).toEqual(['parts[0].music.tonal: is not a part of a rhythm: a rhythm has no pitch.']);
        expect(said(spoiled((a) => { a.parts[0].music.definition.tonic = 60; }))).toEqual(['parts[0].music.definition.tonic: is not a part of a rhythm.']);
        expect(said(spoiled((a) => { a.parts[0].shown = { as: 'stave', colours: false, names: true }; }))).toEqual(['parts[0].shown: cannot be the stave: a rhythm has no pitches to write on it.']);
    });

    it('a part written in bars keeps them: the piece is in its time, and it comes in on a bar line', () => {
        expect(said(spoiled((a) => { a.time = null; }))).toEqual(['parts[1].music.definition.beatsPerBar: is its own time (4 beats in a bar), and the piece has none: the parts of a piece share its time.']);
        expect(said(spoiled((a) => { a.time = 3; }))).toEqual(['parts[1].music.definition.beatsPerBar: is its own time (4 beats in a bar), and the piece has 3: the parts of a piece share its time.']);
        expect(said(spoiled((a) => { a.parts[1].entry.at = 6; }))).toEqual(['parts[1].entry.at: must be the first beat of a bar (a multiple of 4): a part written in bars comes in on a bar line.']);
        expect(said(spoiled((a) => { a.parts[1].entry.at = 8; }))).toEqual([]);
        // A board of cards has no bars of its own: the 4 its music says was never chosen, and it may come in on any beat of a piece in 3.
        const three = piece([part('drum', DRUM, 5), part('bells', BELLS, 1), part('tune', written(3, 60, [[1, 0, 3]]), 3)], { time: 3 });
        expect(said(three)).toEqual([]);
    });

    it('where a part comes in and what it does when it is shorter are said, and nothing else', () => {
        for (const at of [-1, 1.5, '4', ARRANGEMENT_LIMITS.beats.max + 1]) expect(said(spoiled((a) => { a.parts[2].entry.at = at; })), String(at)).toEqual(['parts[2].entry.at: must be a whole number of beats from 0 to 800.']);
        expect(said(spoiled((a) => { a.parts[2].entry.whenShorter = 'repeat'; a.parts[2].entry.until = 8; }))).toEqual([
            'parts[2].entry.until: is not a part of an entry.',
            'parts[2].entry.whenShorter: must be "once", "ostinato" or "silent".',
        ]);
        expect(said(spoiled((a) => { delete a.parts[2].entry; }))).toEqual(['parts[2].entry: must say the beat the part comes in on and what it does where it is shorter than the piece.']);
    });

    it('how a part is heard and shown are said in full', () => {
        expect(said(spoiled((a) => { a.parts[0].sound = { voice: 'Wood Block', volume: 101, muted: 0, solo: 'no', pan: 0 }; }))).toEqual([
            'parts[0].sound.pan: is not a part of a sound.',
            'parts[0].sound.voice: must name what plays it, in lower-case words joined by hyphens.',
            'parts[0].sound.volume: must be a whole number from 0 to 100.',
            'parts[0].sound.muted: must be true or false.',
            'parts[0].sound.solo: must be true or false.',
        ]);
        for (const volume of [-1, 50.5]) expect(said(spoiled((a) => { a.parts[0].sound.volume = volume; }))).toEqual(['parts[0].sound.volume: must be a whole number from 0 to 100.']);
        expect(said(spoiled((a) => { a.parts[0].sound.volume = 0; }))).toEqual([]);
        expect(said(spoiled((a) => { delete a.parts[0].sound; }))).toEqual(['parts[0].sound: must say how the part is heard.']);
        expect(said(spoiled((a) => { a.parts[2].shown = { as: 'video' }; }))).toEqual(['parts[2].shown: must be cards, the stave or one line.']);
        expect(said(spoiled((a) => { a.parts[2].shown = { as: 'cards', set: 'Bell Cards', size: 2 }; }))).toEqual([
            'parts[2].shown.size: is not a part of cards.',
            'parts[2].shown.set: must name the cards, in lower-case words joined by hyphens.',
        ]);
        expect(said(spoiled((a) => { a.parts[1].shown = { as: 'stave', colours: 1, clef: 'bass' }; }))).toEqual([
            'parts[1].shown.clef: is not a part of a stave.',
            'parts[1].shown.colours: must be true or false.',
            'parts[1].shown.names: must be true or false.',
        ]);
    });

    it('a rhythm may be on one line, in a piece of the second version: a tune may not, and a piece of the first version has none', () => {
        const onLine = (a: Loose, i = 0) => { a.version = 2; a.parts[i].shown = { as: 'line' }; };
        expect(said(spoiled((a) => onLine(a)))).toEqual([]);
        for (const version of [0, 3, 1.5, '1', null, undefined]) expect(said(spoiled((a) => { a.version = version; })), String(version)).toEqual(['version: must be a whole number from 1 to 2.']);
        expect(said(spoiled((a) => { onLine(a); a.version = 1; }))).toEqual(['parts[0].shown: is one line, which a piece of version 1 has not: it is a piece of version 2.']);
        expect(said(spoiled((a) => onLine(a, 1)))).toEqual(['parts[1].shown: cannot be one line: a tune has pitches, which a line has no places for.']);
        expect(said(spoiled((a) => { onLine(a); a.parts[0].shown.names = true; }))).toEqual(['parts[0].shown.names: is not a part of a line.']);
        // Of the second version with nothing on a line it is a piece still: a file says no more than what it is.
        expect(said(spoiled((a) => { a.version = 2; }))).toEqual([]);
    });

    it('a piece says the first version that has everything in it', () => {
        expect([versionOf(BAND), versionOf({ parts: [{ shown: { as: 'cards', set: 'syllables' } }, { shown: { as: 'line' } }] }), versionOf({ parts: [] })]).toEqual([1, 2, 1]);
        expect(ARRANGEMENT_VERSION).toBe(2);
    });

    it('where a part was brought from is kept whole, or is null', () => {
        const from = { set: 'syllables', title: 'My Syllable board', digest: `sha256:${'0123456789abcdef'.repeat(4)}`, on: '2026-12-27T21:00:00.000Z' };
        expect(said(spoiled((a) => { a.parts[0].from = from; }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].from = { ...from, on: undefined }; }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].from = 'Rhythm'; }))).toEqual(['parts[0].from: must say where the part was brought from, or be null.']);
        expect(said(spoiled((a) => { a.parts[0].from = { set: 'My Set', title: '', digest: 'sha256:abc', on: 'yesterday', by: 'me' }; }))).toEqual([
            'parts[0].from.by: is not a part of where a part was brought from.',
            'parts[0].from.set: must name what it was made as, in lower-case words joined by hyphens.',
            'parts[0].from.title: must be some words, up to 120 characters.',
            'parts[0].from.digest: must be "sha256:" and 64 hex digits.',
            'parts[0].from.on: must be a date and time, as 2026-12-27T21:00:00.000Z.',
        ]);
    });

    it('a piece has an end: an ostinato does not give it one, and cannot come in after it', () => {
        expect(said(piece([part('drum', DRUM, 0, 'ostinato'), part('bells', BELLS, 2, 'ostinato')]))).toEqual([
            'parts: must have a part that does not repeat without end, or the piece must say how long it is (ends): the piece ends where its longest such part does, and a piece of ostinatos alone would have no end.',
        ]);
        expect(said(piece([part('drum', DRUM, 4, 'ostinato'), part('bells', BELLS)]))).toEqual([
            'parts[0].entry.at: is beat 4, and the piece has ended by then (it is 4 beats long): an ostinato does not make the piece longer.',
        ]);
        expect(said(piece([part('drum', DRUM, 3, 'ostinato'), part('bells', BELLS)]))).toEqual([]);
    });

    it('a piece runs no longer than five minutes, count-in included, whatever its parts come in on', () => {
        // 40 beats a minute: 300 seconds is 200 beats. A count-in of 4 and a part of 4 beats coming in on beat 192 end on beat 200.
        expect(said(piece([part('drum', DRUM, 192)], { tempo: 40 }))).toEqual([]);
        expect(said(piece([part('drum', DRUM, 193)], { tempo: 40 }))).toEqual(['parts: make the piece run longer than 300 seconds.']);
    });
});

describe('the parts on one timeline', () => {
    it('a part is as long as its own music, and the piece as long as its longest part that does not repeat', () => {
        expect([ownBeats(BAND.parts[0]), ownBeats(BAND.parts[1]), ownBeats(BAND.parts[2])]).toEqual([4, 8, 4]);
        expect(lengthOf(BAND)).toBe(8);
        // The bells a bar later make it longer; a drum pattern that repeats never does, wherever it comes in.
        expect(lengthOf(piece([part('tune', TUNE), part('bells', BELLS, 8)], { time: 4 }))).toBe(12);
        expect(lengthOf(piece([part('tune', TUNE), part('drum', DRUM, 6, 'ostinato')], { time: 4 }))).toBe(8);
    });

    it('a part played once is its events in order from the beat it comes in on, each whole, each with its own name', () => {
        expect(placedEvents(BAND, BAND.parts[2])).toEqual([
            { id: 'note-1', pass: 0, at: 4, beats: 2, onsets: [[0, 1]], degree: 1, octave: 0 },
            { id: 'note-2', pass: 0, at: 6, beats: 2, onsets: [[0, 1]], degree: 5, octave: 0 },
        ]);
        // A note held over a bar line is one event still: it is struck once, on beat 3, and no part of it is a second note.
        expect(placedEvents(BAND, BAND.parts[1]).map((e) => [e.id, e.at, e.beats, e.onsets.length, e.degree])).toEqual([
            ['note-1', 0, 1, 1, 1], ['note-2', 1, 2, 1, 2], ['note-3', 3, 2, 1, 7], ['note-4', 5, 1, 0, null], ['note-5', 6, 2, 1, 1],
        ]);
    });

    it('a shorter part does not repeat unless that was chosen: once it has ended, resting it waits, as an ostinato it starts again', () => {
        const on = (whenShorter: WhenShorter) => piece([part('tune', TUNE), part('drum', DRUM, 0, whenShorter)], { time: 4 });
        const starts = (a: Arrangement) => placedEvents(a, a.parts[1]).map((e) => `${e.id}#${e.pass}@${e.at}`);
        expect(starts(on('once'))).toEqual(['card-1#0@0', 'card-2#0@1', 'card-3#0@2']);
        expect(starts(on('silent'))).toEqual(['card-1#0@0', 'card-2#0@1', 'card-3#0@2']);
        expect(starts(on('ostinato'))).toEqual(['card-1#0@0', 'card-2#0@1', 'card-3#0@2', 'card-1#1@4', 'card-2#1@5', 'card-3#1@6']);
        const states = (a: Arrangement) => Array.from({ length: 9 }, (_, b) => stateAt(a, a.parts[1], b));
        expect(states(on('once'))).toEqual(['playing', 'playing', 'playing', 'playing', 'ended', 'ended', 'ended', 'ended', 'ended']);
        expect(states(on('silent'))).toEqual(['playing', 'playing', 'playing', 'playing', 'resting', 'resting', 'resting', 'resting', 'ended']);
        expect(states(on('ostinato'))).toEqual(['playing', 'playing', 'playing', 'playing', 'playing', 'playing', 'playing', 'playing', 'ended']);
    });

    it('parts come in and finish at different points', () => {
        // The drum from the start, the bells from beat 4, the tune a bar after that: 4 + 8 beats and the piece is 12 long.
        const a = piece([part('drum', DRUM, 0, 'once'), part('bells', BELLS, 4, 'silent'), part('tune', TUNE, 4)], { time: 4 });
        expect(lengthOf(a)).toBe(12);
        const row = (i: number) => Array.from({ length: 12 }, (_, b) => stateAt(a, a.parts[i], b).charAt(0)).join('');
        expect(row(0)).toBe('ppppeeeeeeee');
        expect(row(1)).toBe('wwwwpppprrrr');
        expect(row(2)).toBe('wwwwpppppppp');
        expect(placedEvents(a, a.parts[1]).map((e) => e.at)).toEqual([4, 6]);
        expect(placedEvents(a, a.parts[2]).map((e) => e.at)).toEqual([4, 5, 7, 9, 10]);
    });

    it('an ostinato stops where the piece does: its last event stops with it, and a sound that would fall after the end is left out', () => {
        // Three beats again and again under eight: two whole passes, and two beats of a third.
        const three = rhythm([[1, ON], [2, [[0, 1], [3, 2]]]]);
        const a = piece([part('tune', TUNE), part('drum', three, 0, 'ostinato')], { time: 4 });
        expect(placedEvents(a, a.parts[1]).map((e) => [e.id, e.pass, e.at, e.beats, e.onsets])).toEqual([
            ['card-1', 0, 0, 1, [[0, 1]]], ['card-2', 0, 1, 2, [[0, 1], [3, 2]]],
            ['card-1', 1, 3, 1, [[0, 1]]], ['card-2', 1, 4, 2, [[0, 1], [3, 2]]],
            ['card-1', 2, 6, 1, [[0, 1]]], ['card-2', 2, 7, 1, [[0, 1]]],
        ]);
        // Its own music is as it was: the cut is where it falls in the piece, not a change to the part.
        expect((a.parts[1].music.definition as RhythmDefinition).events[1]).toEqual({ id: 'card-2', beats: 2, onsets: [[0, 1], [3, 2]] });
    });

    it('nothing is placed past the end, and a part with no music places nothing', () => {
        const a = piece([part('bells', BELLS), part('drum', DRUM, 2, 'ostinato')]);
        expect(placedEvents(a, a.parts[1]).map((e) => [e.at, e.beats])).toEqual([[2, 1], [3, 1]]);
        const none = { ...part('none', DRUM), music: { kind: 'rhythm', definition: { ...rhythmOf([]) }, bars: false } as PartMusic };
        expect(placedEvents(piece([part('bells', BELLS), none]), none)).toEqual([]);
    });
});

describe('the beat, in seconds', () => {
    it('is a click on every beat, the count-in first, the first beat of each bar accented from the piece\'s first beat', () => {
        const s = scheduleOf(BAND);
        expect(s.beatSeconds).toBe(0.75);
        expect(s.totalBeats).toBe(12);
        expect(s.endsAt).toBe(9);
        expect(s.events).toEqual([]);
        expect(s.clicks.map((c) => c.at)).toEqual([0, 0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25, 6, 6.75, 7.5, 8.25]);
        expect(s.clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([0, 4, 8]);
        // A count-in of three in 4/4 is the end of a bar before the piece: its first accent is the piece's first beat.
        expect(scheduleOf({ ...BAND, countIn: 3 }).clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([3, 7]);
        expect(scheduleOf(piece([part('drum', DRUM), part('tune', written(3, 60, [[1, 0, 3], [2, 0, 3]]))], { time: 3 })).clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([1, 4, 7]);
    });

    it('has no accent where the piece has no time: no beat of it is the first of a bar', () => {
        const s = scheduleOf(piece([part('drum', DRUM), part('bells', BELLS)]));
        expect(s.clicks).toHaveLength(8);
        expect(s.clicks.some((c) => c.accent)).toBe(false);
    });

    it('puts every sound where its beat and its fraction of a beat say, from the start of the track', () => {
        expect(timedEvents(BAND, BAND.parts[0]).map((e) => [e.start, e.end, e.sounds])).toEqual([
            [3, 3.75, [3]], [3.75, 4.5, [3.75, 4.125]], [4.5, 6, [4.5]],
            [6, 6.75, [6]], [6.75, 7.5, [6.75, 7.125]], [7.5, 9, [7.5]],
        ]);
        expect(timedEvents(BAND, BAND.parts[1]).map((e) => e.sounds)).toEqual([[3], [3.75], [5.25], [], [7.5]]);
        expect(timedEvents(BAND, BAND.parts[2]).map((e) => [e.start, e.end])).toEqual([[6, 7.5], [7.5, 9]]);
    });

    it('keeps parts of different rhythms together: a triplet against two even sounds, each exact', () => {
        const threes = rhythm([[1, [[0, 1], [1, 3], [2, 3]]]]);
        const twos = rhythm([[1, [[0, 1], [1, 2]]]]);
        const a = piece([part('long', rhythm([[4, ON], [4, ON]])), part('threes', threes, 0, 'ostinato'), part('twos', twos, 0, 'ostinato')], { tempo: 90, countIn: 0 });
        const of = (i: number) => timedEvents(a, a.parts[i]).flatMap((e) => e.sounds);
        const beat = 60 / 90;
        expect(of(1)).toEqual(Array.from({ length: 8 }, (_, b) => [b, b + 1 / 3, b + 2 / 3].map((x) => x * beat)).flat());
        expect(of(2)).toEqual(Array.from({ length: 8 }, (_, b) => [b, b + 1 / 2].map((x) => x * beat)).flat());
        // On every beat the two are struck at the same instant, to the last bit.
        for (let b = 0; b < 8; b++) expect(of(1)[3 * b]).toBe(of(2)[2 * b]);
    });

    it('does not drift: after two hundred beats two parts of different lengths are still on the same instant, worked out from the beat and not from the times before it', () => {
        // 150 beats a minute: 0.4 seconds a beat, which no sum of 0.4s keeps exact.
        const long = Array.from({ length: 50 }, (): [number, Fraction[]] => [4, ON]);
        const a = piece([part('long', rhythm(long)), part('five', rhythm([[1, ON], [4, ON]]), 0, 'ostinato'), part('one', rhythm([[1, ON]]), 0, 'ostinato')], { tempo: 150, countIn: 2 });
        expect(lengthOf(a)).toBe(200);
        const five = timedEvents(a, a.parts[1]);
        const one = timedEvents(a, a.parts[2]);
        expect(one).toHaveLength(200);
        for (const e of five) {
            expect(e.start).toBe((2 + e.at) * (60 / 150));
            expect(e.start).toBe(one[e.at].start);
        }
        expect(one[199].start).toBe(201 * 0.4);
        let summed = 2 * 0.4;
        for (let i = 0; i < 199; i++) summed += 0.4;
        expect(summed).not.toBe(one[199].start);
    });
});

describe('what is heard', () => {
    const levels = (a: Arrangement, hear?: Parameters<typeof levelsOf>[1]) => Object.fromEntries(levelsOf(a, hear));
    const mixed = (over: Record<string, Partial<Part['sound']>>): Arrangement => ({ ...BAND, parts: BAND.parts.map((p) => ({ ...p, sound: { ...p.sound, ...over[p.id] } })) });

    it('each part at its own level, a muted part not at all', () => {
        expect(levels(BAND)).toEqual({ drum: 1, tune: 1, bells: 1 });
        expect(levels(mixed({ drum: { volume: 40 }, bells: { volume: 0 } }))).toEqual({ drum: 0.4, tune: 1, bells: 0 });
        expect(levels(mixed({ tune: { muted: true } }))).toEqual({ drum: 1, tune: 0, bells: 1 });
    });

    it('while a part is marked solo, only those marked: a muted part is not, and its mark counts for nothing', () => {
        expect(levels(mixed({ bells: { solo: true, volume: 70 } }))).toEqual({ drum: 0, tune: 0, bells: 0.7 });
        expect(levels(mixed({ bells: { solo: true }, drum: { solo: true } }))).toEqual({ drum: 1, tune: 0, bells: 1 });
        expect(levels(mixed({ bells: { solo: true, muted: true } }))).toEqual({ drum: 1, tune: 1, bells: 0 });
        expect(levels(mixed({ bells: { solo: true, muted: true }, drum: { solo: true } }))).toEqual({ drum: 1, tune: 0, bells: 0 });
    });

    it('one part alone when it is asked for by name, muted or not; every other part when it is left out, whatever is marked solo', () => {
        expect(levels(BAND, { only: 'tune' })).toEqual({ drum: 0, tune: 1, bells: 0 });
        expect(levels(mixed({ tune: { muted: true, volume: 60 }, drum: { solo: true } }), { only: 'tune' })).toEqual({ drum: 0, tune: 0.6, bells: 0 });
        expect(levels(BAND, { without: 'tune' })).toEqual({ drum: 1, tune: 0, bells: 1 });
        expect(levels(mixed({ drum: { solo: true }, bells: { muted: true } }), { without: 'tune' })).toEqual({ drum: 1, tune: 0, bells: 0 });
        // The solo mark is for the piece as the parts say it; with a part left out by name, the others are all heard.
        expect(levels(mixed({ drum: { solo: true } }), { without: 'tune' })).toEqual({ drum: 1, tune: 0, bells: 1 });
        expect(levels(mixed({ drum: { solo: true } }))).toEqual({ drum: 1, tune: 0, bells: 0 });
        expect(levels(BAND, null)).toEqual(levels(BAND));
    });
});

describe('what a teacher is told', () => {
    it('that the tunes are not in one key, each said, and nothing moved', () => {
        expect(findingsOf(BAND)).toEqual([{
            code: 'keys-differ', parts: ['tune', 'bells'],
            message: 'Two keys: "Tune" is in G major; "Bells" is in C.',
        }]);
        // The parts are as they were: G is still G, and C still C.
        expect((BAND.parts[1].music.definition as PitchDefinition).tonic).toBe(55);
        expect((BAND.parts[2].music.definition as PitchDefinition).tonic).toBe(60);
    });

    it('how many keys, in words, up to every one there is', () => {
        const at = (...tonics: number[]) => findingsOf(piece(tonics.map((t, i) => part(`p-${i}`, bells(t, [[1, 0, 4]]))))).map((f) => f.message.split(':')[0]);
        expect(at(60, 62, 64)).toEqual(['Three keys']);
        // Counted once however many tunes are in it, and in whatever octave.
        expect(at(60, 62, 72, 62)).toEqual(['Two keys']);
        expect(at(60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71)).toEqual(['Twelve keys']);
    });

    it('nothing where they agree: the same key in another octave is the same key', () => {
        const inD = piece([part('tune', written(4, 50, [[1, 1, 4]])), part('bells', bells(62, [[1, 0, 4]]))], { time: 4 });
        expect(findingsOf(inD)).toEqual([]);
        expect(findingsOf(piece([part('high', bells(60, [[1, 0, 4]])), part('low', bells(60, [[5, 0, 4]]))]))).toEqual([]);
    });

    it('nothing of a rhythm, which has no key, nor of written pitches, which have no do', () => {
        const cards: PartMusic = { kind: 'pitch', definition: tuneOf(60, 4, [[1, 0, 4]]), bars: false, tonal: 'written' };
        expect(findingsOf(piece([part('drum', DRUM), part('notes', cards), part('bells', bells(65, [[1, 0, 4]]))]))).toEqual([]);
        expect(findingsOf(piece([part('notes', cards), part('bells', bells(65, [[1, 0, 4]])), part('more', bells(63, [[1, 0, 4]]))])).map((f) => [f.code, f.parts])).toEqual([['keys-differ', ['bells', 'more']]]);
    });

    it('that an ostinato is part of the way through its pattern at the end, or never gets through it once', () => {
        const three = rhythm([[1, ON], [2, ON]]);
        expect(findingsOf(piece([part('bells', bells(60, [[1, 0, 4], [5, 0, 4]])), part('drum', three, 0, 'ostinato')]))).toEqual([
            { code: 'ostinato-ends-part-way', parts: ['drum'], message: '"Drum" stops 2 beats into its pattern, as the piece ends.' },
        ]);
        expect(findingsOf(piece([part('bells', BELLS), part('drum', rhythm([[4, ON], [4, ON]]), 0, 'ostinato')]))).toEqual([
            { code: 'ostinato-cut-short', parts: ['drum'], message: '"Drum" is 8 beats long and has only 4 before the piece ends.' },
        ]);
        expect(findingsOf(piece([part('bells', BELLS), part('drum', rhythm([[1, ON]]), 3, 'ostinato')]))).toEqual([]);
        expect(findingsOf(piece([part('tune', TUNE), part('drum', DRUM, 0, 'ostinato')], { time: 4 }))).toEqual([]);
    });
});

// ---- What an independent reading of the above found (27 December 2026), each as what should hold ----

describe('the check takes nothing on trust: what the reading found it let through', () => {
    const words = (n: number): string => 'a'.repeat(n);

    it('a name, an id, a title and a voice are each as long as they may be and no longer', () => {
        expect(said(spoiled((a) => { a.parts[0].name = words(60); }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].name = words(61); }))).toEqual(['parts[0].name: must be some words, up to 60 characters.']);
        expect(said(spoiled((a) => { a.parts[0].id = words(64); }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].id = words(65); }))).toEqual(['parts[0].id: must be lower-case words joined by hyphens, up to 64 characters.']);
        expect(said(spoiled((a) => { a.id = words(64); a.title = words(120); }))).toEqual([]);
        expect(said(spoiled((a) => { a.id = words(65); a.title = words(121); }))).toEqual([
            'id: must be lower-case words joined by hyphens, up to 64 characters.',
            'title: must be some words, up to 120 characters.',
        ]);
        expect(said(spoiled((a) => { a.parts[0].sound.voice = words(40); }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].sound.voice = words(41); }))).toEqual(['parts[0].sound.voice: must name what plays it, in lower-case words joined by hyphens.']);
    });

    it('a date that has the shape of one and is not one is refused; the file a part came from is a name, or is left out', () => {
        const from = { set: 'syllables', title: 'My Syllable board', digest: `sha256:${'0123456789abcdef'.repeat(4)}` };
        const on = (date: unknown) => said(spoiled((a) => { a.parts[0].from = { ...from, on: date }; }));
        const no = ['parts[0].from.on: must be a date and time, as 2026-12-27T21:00:00.000Z.'];
        for (const date of ['2026-13-45T25:61:61Z', '2026-02-30T12:00:00Z', '2026-12-27T24:00:00Z', '2026-12-27T21:00:00+01:00', '2026-12-27', 20261227]) expect(on(date), String(date)).toEqual(no);
        for (const date of ['2026-12-27T21:00:00Z', '2026-12-27T21:00:00.5Z', '2026-12-27T21:00:00.000Z', '2024-02-29T23:59:59.999Z']) expect(on(date), date).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].from = { ...from, file: 'Year 3 drums.json' }; }))).toEqual([]);
        expect(said(spoiled((a) => { a.parts[0].from = { ...from, file: words(200) }; }))).toEqual([]);
        for (const file of ['', '  ', words(201), 7]) expect(said(spoiled((a) => { a.parts[0].from = { ...from, file }; })), String(file)).toEqual(['parts[0].from.file: must be a file\'s name, up to 200 characters.']);
    });

    it('minus nought is not the nought a file gives back, so it is no beat, no count and no level', () => {
        expect(said(spoiled((a) => { a.parts[2].entry.at = -0; }))).toEqual(['parts[2].entry.at: must be a whole number of beats from 0 to 800.']);
        expect(said(spoiled((a) => { a.countIn = -0; }))).toEqual(['countIn: must be a whole number of beats from 0 to 8.']);
        expect(said(spoiled((a) => { a.parts[0].sound.volume = -0; }))).toEqual(['parts[0].sound.volume: must be a whole number from 0 to 100.']);
        expect(said(spoiled((a) => { a.parts[2].entry.at = 0; a.countIn = 0; a.parts[0].sound.volume = 0; }))).toEqual([]);
    });

    it('written pitches have no do: they are kept as steps from middle C, and filed anywhere else they are refused', () => {
        const cards = (tonic: number): PartMusic => ({ kind: 'pitch', definition: tuneOf(tonic, 4, [[3, 0, 4]]), bars: false, tonal: 'written' });
        expect(said(piece([part('notes', cards(60))]))).toEqual([]);
        for (const tonic of [62, 48, 72]) expect(said(piece([part('notes', cards(tonic))])), String(tonic)).toEqual(['parts[0].music.definition.tonic: must be 60 (middle C) for written pitches: they have no do, and are kept as steps from middle C.']);
        // Do may be on any pitch, and a key may be any key: it is only pitches with no do that are filed in one place.
        expect(said(piece([part('bells', bells(62, [[3, 0, 4]]))]))).toEqual([]);
        expect(said(piece([part('tune', written(4, 62, [[3, 0, 4]]))], { time: 4 }))).toEqual([]);
    });

    it('a part written in bars is whole bars long, so it ends, and an ostinato of it starts again, on a bar line', () => {
        const six = written(4, 60, [[1, 0, 4], [3, 0, 2]]);
        expect(said(piece([part('six', six)], { time: 4 }))).toEqual(['parts[0].music.definition.events: last 6 beats, which is not a whole number of bars of 4: a part written in bars ends at the end of a bar.']);
        expect(said(piece([part('long', bells(60, [[1, 0, 4], [2, 0, 4], [3, 0, 4]])), part('six', six, 0, 'ostinato')], { time: 4 }))).toHaveLength(1);
        expect(said(piece([part('three', written(3, 60, [[1, 0, 2], [2, 0, 1], [3, 0, 3]]))], { time: 3 }))).toEqual([]);
        // A whole number of bars, again and again: every pass starts on a bar line, and a note is never cut by one that was not there.
        const eight = piece([part('long', bells(60, [[1, 0, 4], [2, 0, 4], [3, 0, 4], [4, 0, 4]])), part('tune', TUNE, 0, 'ostinato')], { time: 4 });
        expect(said(eight)).toEqual([]);
        expect(placedEvents(eight, eight.parts[1]).filter((e) => e.id === 'note-1').map((e) => e.at)).toEqual([0, 8]);
        // A board of cards has no bars of its own, and may be any length in a piece with bars.
        expect(said(piece([part('bells', bells(60, [[1, 0, 2], [5, 0, 1]])), part('tune', TUNE)], { time: 4 }))).toEqual([]);
    });

    it('a rhythm written in bars is held to the piece\'s time as a tune is', () => {
        const barred: PartMusic = { kind: 'rhythm', definition: rhythmOf([[1, ON], [1, ON], [2, ON]]), bars: true };
        expect(said(piece([part('drum', barred)], { time: 4 }))).toEqual([]);
        expect(said(piece([part('drum', barred)], { time: 2 }))).toEqual(['parts[0].music.definition.beatsPerBar: is its own time (4 beats in a bar), and the piece has 2: the parts of a piece share its time.']);
        expect(said(piece([part('drum', barred)]))).toEqual(['parts[0].music.definition.beatsPerBar: is its own time (4 beats in a bar), and the piece has none: the parts of a piece share its time.']);
    });
});

describe('a piece in bars is whole bars long', () => {
    /** Six beats of cards in a piece of four in a bar: a bar and a half. */
    const SIX = rhythm([[1, ON], [1, ON], [2, ON], [1, ON], [1, ON]]);
    const on = (whenShorter: WhenShorter, time: number | null = 4) => piece([part('drum', SIX), part('bells', BELLS, 0, whenShorter)], { time });

    it('it goes on to the end of the bar its last part ends in; with no bars it ends where that part does', () => {
        expect([lastEndOf(on('once')), lengthOf(on('once'))]).toEqual([6, 8]);
        expect([lastEndOf(on('once', null)), lengthOf(on('once', null))]).toEqual([6, 6]);
        expect(lengthOf(on('once', 3))).toBe(6);
        expect(lengthOf(on('once', 2))).toBe(6);
        expect(lengthOf(on('once', 8))).toBe(8);
        // An ostinato is still not counted, wherever it would have got to.
        expect(lengthOf(piece([part('bells', BELLS), part('drum', SIX, 0, 'ostinato')], { time: 4 }))).toBe(4);
        expect(lengthOf(piece([part('bells', BELLS, 1), part('drum', SIX, 0, 'ostinato')], { time: 4 }))).toBe(8);
    });

    it('to that bar line the beat goes on, an ostinato goes on, a part that rests goes on resting, and a part that plays once has finished', () => {
        const a = piece([part('drum', SIX), part('bells', BELLS, 0, 'silent'), part('one', rhythm([[1, ON]]), 0, 'ostinato'), part('tune', TUNE, 0, 'once', { music: written(4, 55, [[1, 1, 4]]) })], { time: 4 });
        expect(said(a)).toEqual([]);
        const row = (i: number) => Array.from({ length: 9 }, (_, b) => stateAt(a, a.parts[i], b).charAt(0)).join('');
        expect(row(0)).toBe('ppppppeee');
        expect(row(1)).toBe('pppprrrre');
        expect(row(2)).toBe('ppppppppe');
        expect(row(3)).toBe('ppppeeeee');
        expect(placedEvents(a, a.parts[2]).map((e) => e.at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(placedEvents(a, a.parts[0]).map((e) => e.at)).toEqual([0, 1, 2, 4, 5]);
        const s = scheduleOf({ ...a, countIn: 0 });
        expect(s.totalBeats).toBe(8);
        expect(s.clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([0, 4]);
    });

    it('the teacher is told where that is past the last part\'s end, and nothing where the parts end on a bar line', () => {
        expect(findingsOf(on('once'))).toEqual([{
            code: 'ends-with-its-bar', parts: ['drum'],
            message: 'The piece goes on to the end of bar 2: "Drum" ends 2 beats before.',
        }]);
        const two = piece([part('drum', rhythm([[1, ON], [2, ON]])), part('more', rhythm([[2, ON], [1, ON]]))], { time: 4, countIn: 4 });
        expect(findingsOf(two)).toEqual([{
            code: 'ends-with-its-bar', parts: ['drum', 'more'],
            message: 'The piece goes on to the end of bar 1: "Drum" and "More" end 1 beat before.',
        }]);
        expect(findingsOf(on('once', null))).toEqual([]);
        // Six beats are two whole bars of three: nothing is said of where the piece ends (its count-in of four is another matter).
        expect(findingsOf(on('once', 3)).map((f) => f.code)).toEqual(['count-in-part-bar']);
        expect(findingsOf({ ...on('once', 3), countIn: 3 })).toEqual([]);
        expect(findingsOf(piece([part('tune', TUNE), part('drum', DRUM, 0, 'ostinato')], { time: 4 }))).toEqual([]);
    });

    it('an ostinato may come in during those last beats, and its room is counted from where it comes in', () => {
        expect(said(piece([part('drum', SIX), part('one', rhythm([[1, ON]]), 7, 'ostinato')], { time: 4 }))).toEqual([]);
        expect(said(piece([part('drum', SIX), part('one', rhythm([[1, ON]]), 8, 'ostinato')], { time: 4 }))).toEqual([
            'parts[1].entry.at: is beat 8, and the piece has ended by then (it is 8 beats long): an ostinato does not make the piece longer.',
        ]);
        // Four beats of pattern coming in on beat 5 of eight: three beats of room, so it never gets through once. From beat 4 it would.
        const late = (at: number) => findingsOf(piece([part('bells', bells(60, [[1, 0, 4], [5, 0, 4]])), part('drum', DRUM, at, 'ostinato')])).map((f) => f.code);
        expect(late(5)).toEqual(['ostinato-cut-short']);
        expect(late(4)).toEqual([]);
        expect(late(2)).toEqual(['ostinato-ends-part-way']);
    });

    it('how long a piece may run is counted to that bar line', () => {
        // 40 beats a minute: 300 seconds is 200 beats, 196 after a count-in of 4. A part ending on beat 194 ends the piece on 196 in 4s.
        expect(said(piece([part('drum', rhythm([[2, ON]]), 192)], { tempo: 40, time: 4 }))).toEqual([]);
        expect(said(piece([part('drum', rhythm([[2, ON]]), 195)], { tempo: 40, time: 4 }))).toEqual(['parts: make the piece run longer than 300 seconds.']);
        expect(said(piece([part('drum', rhythm([[2, ON]]), 195)], { tempo: 40 }))).toEqual(['parts: make the piece run longer than 300 seconds.']);
        expect(said(piece([part('drum', rhythm([[1, ON]]), 195)], { tempo: 40 }))).toEqual([]);
    });
});

describe('the count-in and the bars', () => {
    it('a count-in of whole bars, or none, needs no word; any other is said as it will be counted', () => {
        const three = (countIn: number) => findingsOf(piece([part('tune', written(3, 60, [[1, 0, 3], [2, 0, 3]]))], { time: 3, countIn }));
        expect(three(3)).toEqual([]);
        expect(three(6)).toEqual([]);
        expect(three(0)).toEqual([]);
        expect(three(4)).toEqual([{ code: 'count-in-part-bar', parts: [], message: 'A count-in of 4 beats is counted "3, 1, 2, 3". The piece starts on the next 1.' }]);
        expect(findingsOf({ ...BAND, countIn: 2 }).filter((f) => f.code === 'count-in-part-bar').map((f) => f.message)).toEqual(['A count-in of 2 beats is counted "3, 4". The piece starts on the next 1.']);
        expect(findingsOf({ ...BAND, countIn: 1 }).filter((f) => f.code === 'count-in-part-bar').map((f) => f.message)).toEqual(['A count-in of 1 beat is counted "4". The piece starts on the next 1.']);
        // A piece with no bars has no bar for its count to be part of.
        expect(findingsOf(piece([part('drum', DRUM), part('bells', BELLS)], { countIn: 3 }))).toEqual([]);
    });

    it('what is said is what is played: the accents of the count are the 1s it names', () => {
        // Counted "3, 1, 2, 3": the second click is the 1. Two bars of four counted in: both their first beats.
        expect(scheduleOf(piece([part('tune', written(3, 60, [[1, 0, 3]]))], { time: 3, countIn: 4 })).clicks.map((c) => (c.accent ? '1' : '.')).join('')).toBe('.1..1..');
        expect(scheduleOf({ ...BAND, countIn: 8 }).clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([0, 4, 8, 12]);
    });
});

describe('what is heard: a name, a level and a mark', () => {
    const levels = (a: Arrangement, hear?: Parameters<typeof levelsOf>[1]) => Object.fromEntries(levelsOf(a, hear));
    const mixed = (over: Record<string, Partial<Part['sound']>>): Arrangement => ({ ...BAND, parts: BAND.parts.map((p) => ({ ...p, sound: { ...p.sound, ...over[p.id] } })) });

    it('a name that is no part of the piece is refused: it is not silence, and it is not the whole piece', () => {
        for (const hear of [{ only: 'drums' }, { without: 'drums' }, { only: '' }, { without: 'Drum' }]) {
            expect(() => levelsOf(BAND, hear), JSON.stringify(hear)).toThrow(ArrangementError);
        }
        expect(() => levelsOf(BAND, { only: 'drums' })).toThrow('hear: names "drums", which is no part of this piece.');
        expect(levels(BAND, { only: 'drum' })).toEqual({ drum: 1, tune: 0, bells: 0 });
    });

    it('a part\'s level is its own volume however it comes to be heard, to the last hundredth', () => {
        const quiet = mixed({ drum: { volume: 40 }, bells: { volume: 1 }, tune: { volume: 99 } });
        expect(levels(quiet)).toEqual({ drum: 0.4, tune: 0.99, bells: 0.01 });
        expect(levels(quiet, { without: 'tune' })).toEqual({ drum: 0.4, tune: 0, bells: 0.01 });
        expect(levels(quiet, { only: 'bells' })).toEqual({ drum: 0, tune: 0, bells: 0.01 });
    });

    it('a part marked solo and turned right down is still the one marked: the others are not heard', () => {
        expect(levels(mixed({ bells: { solo: true, volume: 0 } }))).toEqual({ drum: 0, tune: 0, bells: 0 });
    });

    it('a part that rests to the end is resting on the piece\'s last beat, and has ended only after it', () => {
        const a = piece([part('tune', TUNE), part('bells', BELLS, 0, 'silent')], { time: 4 });
        expect([stateAt(a, a.parts[1], 7), stateAt(a, a.parts[1], 8)]).toEqual(['resting', 'ended']);
    });
});
