// A tune whose beats are broken into shorter notes (BrokenTune, src/music/pitch.ts): what one is, and what is refused;
// where its notes fall in a piece and how long each is heard; what its lane shows, and the ways it cannot be shown; and
// which version of a piece holds one. How the stave draws it is stave-broken.test.ts.
import { describe, expect, it } from 'vitest';
import { hasBrokenBeats, ownBeats, placedEvents, timedEvents, validateArrangement, versionOf, type Arrangement } from '../../src/music/arrangement';
import { readPiece, writePiece } from '../../src/music/arrangement-file';
import { frequencyOfMidi, isBroken, midiOf, ofQuarters, parsePitch, quarters, validatePitch, validateTune, type BrokenEvent } from '../../src/music/pitch';
import { laneOf, lanesOfPiece, partAt, partProblems, soundOf } from '../../src/teach/arrangement';
import { setShown, setTonic, shownChoices } from '../../src/teach/arrangement-edit';
import { resourceProblem } from '../../src/project/resources';
import { songArrangement, songBoards } from '../../src/teach/arrangement-song';
import { brokenTune, pieceOf } from './broken-tunes';

type Loose = Record<string, any>;
const loose = (v: unknown): Loose => JSON.parse(JSON.stringify(v));
const said = (v: unknown) => validateTune(v).map((p) => `${p.path}: ${p.message}`);
/** One bar with everything in it: four semiquavers, a syncopation held into the next beat, a rest and a flat. */
const BAR = brokenTune(['5:1 5:1 5:1 5:1', '5:1 5:2 5:2 5:1 3:2', 'b7:1 -:1 1:2']);

describe('a tune with broken beats', () => {
    it('is events of whole beats, with notes on quarters of a beat inside them', () => {
        expect(validateTune(BAR)).toEqual([]);
        expect(BAR.events.map((e) => [e.beats, isBroken(e) ? e.notes.length : 0])).toEqual([[1, 4], [2, 5], [1, 2]]);
        expect((BAR.events[1] as BrokenEvent).notes[2]).toEqual({ at: [3, 4], lasts: [1, 2], degree: 5, octave: 0 });
        expect(ownBeats(pieceOf(BAR).parts[0])).toBe(4);
        // One of the first version is a tune still, and may have rests and notes of whole beats beside its broken ones in the second.
        expect(validateTune({ ...BAR, version: 1, events: [{ id: 'a', degree: 1, octave: 0, beats: 4 }] })).toEqual([]);
        expect(validateTune(brokenTune(['1:2 3:2', 2, { degree: 5, beats: 1 }]))).toEqual([]);
    });

    it('is no saved board\'s music, which is of the first version: read as that, it is refused, and nothing of it is taken for a rest', () => {
        expect(validatePitch(BAR)[0]).toEqual({ path: 'version', message: 'must be 1.' });
        expect(() => parsePitch(BAR)).toThrow('version: must be 1.');
        // A broken beat in a tune that says it is of the first version is a fault in it, not a newer thing.
        const older = said({ ...BAR, version: 1 });
        expect(older[0]).toBe('events[0].notes: is not a part of an event.');
        const board = songBoards().notes;
        expect(resourceProblem(board)).toBeNull();
        expect(resourceProblem({ ...board, definition: BAR })).toMatch(/version/);
    });

    it('says what is wrong with a note, where it is', () => {
        const spoiled = (change: (notes: Loose[], event: Loose) => void, event = 0) => { const t = loose(BAR); change(t.events[event].notes, t.events[event]); return said(t); };
        expect(spoiled((n) => { n[1].at = [1, 3]; })).toEqual(['events[0].notes[1].at: must be [numerator, denominator], on a quarter of a beat.']);
        expect(spoiled((n) => { n[1].lasts = [0, 4]; })).toEqual(['events[0].notes[1].lasts: must be [numerator, denominator], a quarter of a beat or more.']);
        expect(spoiled((n) => { n[3].lasts = [1, 2]; })).toEqual(['events[0].notes[3].lasts: must end inside the event\'s 1 beat.']);
        expect(spoiled((n) => { n[1].at = [0, 1]; })).toEqual(['events[0].notes[1].at: must not come before the note before it has ended.']);
        expect(spoiled((n) => { n[0].degree = 8; n[0].octave = 3; n[0].alter = 0; n[0].tie = true; })).toEqual([
            'events[0].notes[0].tie: is not a part of a note.', 'events[0].notes[0].degree: must be a whole number from 1 (do) to 7 (ti).',
            'events[0].notes[0].octave: must be a whole number from 0 to 2.', 'events[0].notes[0].alter: must be -1 (lowered) or 1 (raised), or left out.',
        ]);
        expect(spoiled((n) => { n.length = 0; })).toEqual(['events[0].notes: must list at least one note: a rest is an event with no notes of its own.']);
        expect(spoiled((_, e) => { e.notes = 'G G'; })).toEqual(['events[0].notes: must list at least one note: a rest is an event with no notes of its own.']);
        expect(spoiled((_, e) => { e.degree = 5; })).toEqual(['events[0].degree: is not a part of a broken beat.']);
        expect(spoiled((_, e) => { e.beats = 5; })).toEqual(['events[0].beats: must be a whole number of beats from 1 to 4.']);
        expect(spoiled((n) => { n.push(...Array.from({ length: 13 }, () => ({ ...n[3] }))); }).filter((m) => m.includes('at most'))).toEqual(['events[0].notes: can hold at most 16 notes.']);
        expect(spoiled((n) => { (n as unknown[])[0] = 5; })[0]).toBe('events[0].notes[0]: must be an object.');
    });

    it('is as long as any tune may be and no longer, its broken beats counted with the rest', () => {
        const of = (events: number) => brokenTune(Array.from({ length: events }, () => '5:8 3:8'), { tempo: 40 });
        // At 40 a minute: 48 of them, four beats each, and the count-in are 294 seconds, and 49 are 300. One more is too long.
        expect(said(of(49))).toEqual([]);
        expect(said(of(50))).toEqual(['events: make it run longer than 300 seconds.']);
    });

    it('a note may be lowered or raised by a semitone from its scale point, whatever key do is in', () => {
        const at = (alter?: -1 | 1, tonic = 60) => midiOf({ tonic }, { degree: 7, octave: 0, ...(alter ? { alter } : {}) });
        expect([at(), at(-1), at(1), at(-1, 55)]).toEqual([71, 70, 72, 65]);
        expect([quarters([1, 2]), quarters([3, 4]), quarters([5, 4]), quarters([2, 1])]).toEqual([2, 3, 5, 8]);
        expect([1, 2, 3, 4, 6].map(ofQuarters)).toEqual([[1, 4], [1, 2], [3, 4], [1, 1], [3, 2]]);
    });
});

describe('in a piece', () => {
    it('each note falls where it is written, and a note held over a beat is struck once', () => {
        const arr = pieceOf(BAR), events = placedEvents(arr, arr.parts[0]);
        expect(events.map((e) => [e.at, e.beats, e.onsets.length, e.degree])).toEqual([[0, 1, 4, null], [1, 2, 5, null], [3, 1, 2, null]]);
        expect(events[1].notes).toEqual((BAR.events[1] as BrokenEvent).notes);
        // At 60 a minute a beat is a second, after a count-in of four.
        expect(timedEvents(arr, arr.parts[0]).flatMap((e) => e.sounds)).toEqual([4, 4.25, 4.5, 4.75, 5, 5.25, 5.75, 6.25, 6.5, 7, 7.5]);
    });

    it('each is heard at its own pitch for as long as it lasts, a flat one a semitone lower', () => {
        const arr = pieceOf(BAR), { sounds } = soundOf(arr);
        expect(sounds.map((h) => h.at)).toEqual([4, 4.25, 4.5, 4.75, 5, 5.25, 5.75, 6.25, 6.5, 7, 7.5]);
        // (The organ rings on for six hundredths of a second when it is let go.)
        expect(sounds.map((h) => Math.round((h.voice.length - 0.06) * 1000) / 1000)).toEqual([0.25, 0.25, 0.25, 0.25, 0.25, 0.5, 0.5, 0.25, 0.5, 0.25, 0.5]);
        /** How strongly a sound has a frequency in it. */
        const has = (h: (typeof sounds)[number], hz: number) => { let s = 0, c = 0; for (let i = 0; i < 4000; i++) { const t = 0.04 + i / 22050, v = h.voice.at(t); s += v * Math.sin(2 * Math.PI * hz * t); c += v * Math.cos(2 * Math.PI * hz * t); } return Math.hypot(s, c); };
        for (const [i, midi] of [[0, 67], [8, 64], [9, 70], [10, 60]] as const) for (const near of [-1, 1]) expect(has(sounds[i], frequencyOfMidi(midi)), `sound ${i}`).toBeGreaterThan(1.5 * has(sounds[i], frequencyOfMidi(midi + near)));
    });

    it('where the piece ends part of the way through one, its notes stop there', () => {
        // Over again for as long as the piece lasts, which is six beats: the second time ends one beat into the held pair.
        const arr = pieceOf(BAR, { entry: { at: 0, whenShorter: 'ostinato' } }, { time: 4, ends: 8 });
        const cut = placedEvents({ ...arr, time: null, ends: 6 }, arr.parts[0]).at(-1)!;
        expect([cut.at, cut.beats, cut.onsets]).toEqual([5, 1, [[0, 1], [1, 4], [3, 4]]]);
        expect(cut.notes!.map((n) => n.lasts)).toEqual([[1, 4], [1, 2], [1, 4]]);
        const lane = laneOf({ ...arr, time: 4, ends: 6 } as Arrangement, arr.parts[0]);
        if (lane.ok === false || lane.as !== 'stave') throw new Error('not a stave');
        expect(lane.tune.notes.at(-1)).toMatchObject({ at: 5, beats: 1, quarters: [{ at: 0, lasts: 1 }, { at: 1, lasts: 2 }, { at: 3, lasts: 1 }] });
    });

    it('it is shown on the stave, and by no cards: each is told why', () => {
        const arr = pieceOf(BAR), [part] = arr.parts;
        expect(partProblems(arr)).toEqual([]);
        expect(shownChoices(arr, part).map((c) => c.label)).toEqual(['The stave']);
        for (const set of ['pitch', 'handsigns', 'syllables', 'pitches', 'notation']) {
            const lane = laneOf(arr, { ...part, shown: { as: 'cards', set } });
            expect(lane.ok === false && lane.why, set).toBe('"Tune" has beats of several notes, which no cards here can show. The stave can.');
        }
        const as = setShown(arr, part.id, { as: 'cards', set: 'pitch' });
        expect(as.ok === false && as.why).toBe('"Tune" has beats of several notes, which no cards here can show. The stave can.');
        const loose_ = laneOf({ ...arr, time: null }, { ...part, music: { ...part.music, bars: false } as Arrangement['parts'][number]['music'] });
        expect(loose_.ok === false && loose_.why).toBe('"Tune" cannot be shown on the stave: it has beats of several notes, and no bars to write them in.');
    });

    it('it is said beat by beat: each pitch in turn, one held over from the beat before, and what is silent', () => {
        const arr = pieceOf(BAR);
        expect([0, 1, 2, 3].map((b) => partAt(arr, arr.parts[0], b).words)).toEqual(['G, G, G, G', 'G, G, G', 'G (held on), G, E', 'B♭, a rest, C']);
    });

    it('its tonic may be put somewhere else for the piece: every note moves with it, the flat ones too', () => {
        // Sol, a lowered ti and ti: in G a D, an F with its sharp taken off, and an F sharp.
        const arr = pieceOf(brokenTune(['5:1 5:1 5:1 5:1', 'b7:2 7:2', 2])), moved = setTonic(arr, 'part-1', 55);
        if (moved.ok === false) throw new Error(moved.why);
        expect(partProblems(moved.arr)).toEqual([]);
        expect([0, 1].map((b) => partAt(moved.arr, moved.arr.parts[0], b).words)).toEqual(['D, D, D, D', 'F, F♯']);
        expect(moved.arr.parts[0].music).toEqual(arr.parts[0].music);
        // As any tune is, it is kept where it is where a note of it would lie off the stave.
        const off = setTonic(pieceOf(BAR), 'part-1', 55);
        expect(off.ok === false && off.why).toMatch(/^"Tune" cannot be shown as it is in G\. The stave here cannot write "Tune"/);
    });

    it('a note that would need two flats, or that lies off the stave, is not written: the lane says so', () => {
        // (In F, fa is B flat already: the high fa is on the middle line, and lowered it would be flat twice over.)
        for (const tune of [brokenTune(["b4':4", 3], { tonic: 53 }), brokenTune(["5':4", 3])]) {
            const arr = pieceOf(tune);
            expect(validateArrangement(arr)).toEqual([]);
            expect(partProblems(arr)).toEqual([{ part: 'part-1', of: 'lane', message: 'The stave here cannot write "Tune" as it is: its key, its time or one of its notes is not one this stave writes.' }]);
        }
    });
});

describe('which piece holds one', () => {
    it('one of the third version, and it is said so: an older version of one is refused', () => {
        const arr = pieceOf(BAR);
        expect([hasBrokenBeats(arr.parts[0]), versionOf(arr), versionOf(songArrangement())]).toEqual([true, 3, 3]);
        for (const version of [1, 2]) {
            expect(validateArrangement({ ...arr, version }).map((p) => `${p.path}: ${p.message}`)).toEqual([`parts[0].music.definition.version: is a tune with broken beats, which a piece of version ${version} has not: it is a piece of version 3.`]);
        }
        expect(hasBrokenBeats({ music: { kind: 'pitch', definition: { ...BAR, version: 1, events: [{ id: 'a', degree: 1, octave: 0, beats: 4 }] }, bars: true, tonal: 'key' } })).toBe(false);
    });

    it('its file is read back as it was written', () => {
        const arr = pieceOf(BAR), read = readPiece(writePiece(arr, '2026-12-31T00:00:00.000Z'));
        expect(read.ok === true && read.piece).toEqual(arr);
        expect(lanesOfPiece(arr).lanes[0].content?.as).toBe('stave');
    });
});
