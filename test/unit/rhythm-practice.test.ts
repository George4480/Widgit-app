import { describe, expect, it } from 'vitest';
import { midiOf, toRhythm, type PitchDefinition } from '../../src/music/pitch';
import { parseRhythm, schedule, type RhythmDefinition, type RhythmEvent } from '../../src/music/rhythm';
import { beatCellsOf, type BeatCell } from '../../src/music/beat-cells';
import { phraseTrack, countInOf, SAMPLE_RATE } from '../../src/exercises/sound';
import { LEVELS } from '../../src/audio/levels';
import { click } from '../../src/audio/synth';
import { musicOf } from '../../src/teach/compile-stave';
import type { StaveTune } from '../../src/notation/stave-board';

/** The release gate's tune: G major, 4/4, 80 beats a minute. G4 1 beat, A4 2, F sharp 4 2 (over the barline), a rest of 1, G4 2. */
const FIXTURE: StaveTune = { time: 4, tonic: 55, colours: false, names: true, notes: [
    { at: 0, step: 2, beats: 1 }, { at: 1, step: 3, beats: 2 }, { at: 3, step: 1, beats: 2 },
    { at: 5, step: null, beats: 1 }, { at: 6, step: 2, beats: 2 },
] };
const fixture = (): PitchDefinition => musicOf(FIXTURE, 'Practice fixture', 80, 4);

/** A rhythm written out by hand, for what the stave cannot write (sounds inside a beat, five beats in a bar). */
const rhythmOf = (events: readonly Omit<RhythmEvent, 'id'>[], over: Partial<RhythmDefinition> = {}): RhythmDefinition => parseRhythm({
    version: 1, id: 'hand-made', title: 'Hand made', tempo: 60, beatsPerBar: 4, countIn: 4,
    events: events.map((e, i) => ({ id: `e-${i + 1}`, ...e })), ...over,
});

/** Frozen all the way down, so a function that changed its input would throw. */
function deepFreeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null) {
        for (const v of Object.values(value)) deepFreeze(v);
        Object.freeze(value);
    }
    return value;
}

const kindsOf = (bars: readonly { cells: readonly BeatCell[] }[]) => bars.map((b) => b.cells.map((c) => c.kind));

it('projects the stave fixture without changing its music, and schedules the hold as one attack', () => {
    const pitch = fixture();
    const before = structuredClone(pitch);
    const rhythm = parseRhythm(toRhythm(pitch));
    expect(pitch.events.map((e) => midiOf(pitch, e))).toEqual([67, 69, 66, null, 67]);
    expect(rhythm).toMatchObject({ id: pitch.id, tempo: 80, beatsPerBar: 4, countIn: 4 });
    expect(rhythm.events).toEqual(pitch.events.map(({ id, beats, degree }) => ({ id, beats, onsets: degree === null ? [] : [[0, 1]] })));
    expect(pitch).toEqual(before);
    const timing = schedule(rhythm);
    expect(timing.events.map((e) => e.startBeat - rhythm.countIn)).toEqual([0, 1, 3, 5, 6]);
    expect(timing.totalBeats - rhythm.countIn).toBe(8);
    expect(timing.events.flatMap((e) => e.onsets).map((t) => t - 3)).toEqual([0, 0.75, 2.25, 4.5]);
});

describe('phraseTrack: a phrase\'s rhythm as Rhythm sounds it, timed by the phrase', () => {
    const notes = (track: ReturnType<typeof phraseTrack>) => track.hits.filter((h) => h.kind === 'note');
    /** The samples from `from` up to `to` seconds. */
    const span = (samples: Float64Array, from: number, to: number) => samples.subarray(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE));
    const peak = (samples: ArrayLike<number>) => Array.from(samples).reduce((p, s) => Math.max(p, Math.abs(s)), 0);

    it('the gate fixture: one hummed attack a note at 0, 0.75, 2.25 and 4.5 s after the count-in, each held to near its end, none on the rest', () => {
        const track = phraseTrack(toRhythm(fixture()), { beat: false });
        expect(track.voice).toBe('hum');
        const n = notes(track);
        expect(n.map((h) => h.at - 3)).toEqual([0, 0.75, 2.25, 4.5]);
        // Beats from the start of the track: the count-in's four, then the phrase's 0, 1, 3 and 6.
        expect(n.map((h) => h.beat)).toEqual([4, 5, 7, 10]);
        // The rest (note-4) has no sound; the F sharp (note-3) over the barline has one.
        expect(n.map((h) => h.event)).toEqual(['note-1', 'note-2', 'note-3', 'note-5']);
        expect(n.map((h) => h.sound)).toEqual(['hum', 'hum', 'hum', 'hum']);
        // 0.88 of each note: 1 beat of 0.75 s, then three of 2 beats.
        n.forEach((h, i) => expect(h.seconds, `note ${i + 1}`).toBeCloseTo([0.66, 1.32, 1.32, 1.32][i], 12));
        // The count-in is a bar of clicks, its first accented; the beat clicks are off, so nothing else sounds.
        expect(track.hits.filter((h) => h.kind === 'count-in').map((h) => [h.at, h.sound])).toEqual([[0, 'accent'], [0.75, 'click'], [1.5, 'click'], [2.25, 'click']]);
        expect(track.hits.filter((h) => h.kind === 'beat')).toEqual([]);
        expect(track.hits).toHaveLength(8);
        expect(track.end).toBe(9);
        expect(track.samples.length).toBe(Math.round(9.6 * SAMPLE_RATE));
        // Heard: the held beat of the F sharp (bar 2, beat 1) still sounds; the rest after it (bar 2, beat 2) is silent.
        expect(peak(span(track.samples, 6.0, 6.5))).toBeGreaterThan(0.2);
        expect(peak(span(track.samples, 6.75, 7.5))).toBe(0);
        // And the hum stops a little before the next note, so each attack is heard to start.
        expect(peak(span(track.samples, 3.0 + 0.66 + 0.061, 3.75))).toBe(0);
    });

    it('with the beat clicks on, a click on every beat of the phrase, accented on each bar\'s first, and the rest has a click alone', () => {
        const track = phraseTrack(toRhythm(fixture()), { beat: true });
        const beats = track.hits.filter((h) => h.kind === 'beat');
        expect(beats.map((h) => h.beat - 4)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        // Every sound is listed in the order it is heard: the count-in, then the beats' clicks with the notes among them.
        const times = track.hits.map((h) => h.at);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(beats.map((h) => h.sound)).toEqual(['accent', 'click', 'click', 'click', 'accent', 'click', 'click', 'click']);
        // The notes are as with the clicks off.
        expect(notes(track)).toEqual(notes(phraseTrack(toRhythm(fixture()), { beat: false })));
        // The rest's beat holds exactly one unaccented click at the click's level, made here from the click itself.
        const rest = span(track.samples, 6.75, 7.5);
        const alone = Array.from(rest, (_, i) => LEVELS.click * click(false).at(i / SAMPLE_RATE));
        expect(peak(rest.map((s, i) => s - alone[i]))).toBeLessThan(1e-12);
        expect(peak(rest)).toBeGreaterThan(0.1);
    });

    it('a phrase shorter than its count-in is counted in by knocks, as Rhythm counts in a short pattern', () => {
        // A bar of 2/4, counted in for four beats.
        const two = musicOf({ time: 2, tonic: 60, colours: false, names: true, notes: [{ at: 0, step: 0, beats: 1 }, { at: 1, step: 1, beats: 1 }] }, 'Two', 80, 4);
        const track = phraseTrack(toRhythm(two), { beat: true });
        expect(countInOf(2, 4).every((c) => c.knock)).toBe(true);
        expect(track.hits.filter((h) => h.kind === 'count-in').map((h) => h.sound)).toEqual(['knock', 'knock', 'knock', 'knock']);
        // No note lasts more than a beat, so they are clapped (a clap needs no holding).
        expect(track.voice).toBe('clap');
        expect(notes(track).map((h) => [h.at, h.sound, h.seconds])).toEqual([[3, 'clap', undefined], [3.75, 'clap', undefined]]);
        expect(track.hits.filter((h) => h.kind === 'beat').map((h) => h.sound)).toEqual(['accent', 'click']);
        // A phrase as long as the count-in is counted in by clicks.
        const four = musicOf({ ...FIXTURE, notes: [{ at: 0, step: 0, beats: 4 }] }, 'Four', 80, 4);
        expect(phraseTrack(toRhythm(four), { beat: false }).hits.filter((h) => h.kind === 'count-in').map((h) => h.sound)).toEqual(['accent', 'click', 'click', 'click']);
        // So are the same two notes written in a bar of 4/4: the stave fills their bar with rests, a bar as long as the count-in.
        const filled = musicOf({ ...FIXTURE, notes: [{ at: 0, step: 0, beats: 1 }, { at: 1, step: 1, beats: 1 }] }, 'Filled', 80, 4);
        expect(toRhythm(filled).events.reduce((sum, e) => sum + e.beats, 0)).toBe(4);
        expect(phraseTrack(toRhythm(filled), { beat: false }).hits.filter((h) => h.kind === 'count-in').map((h) => h.sound)).toEqual(['accent', 'click', 'click', 'click']);
    });

    it('3/4 at 100 beats a minute: accents on the first beat of each bar of three, the count-in a bar of three', () => {
        const waltz = musicOf({ time: 3, tonic: 60, colours: false, names: true, notes: [
            { at: 0, step: 0, beats: 3 }, { at: 3, step: 2, beats: 1 }, { at: 4, step: 4, beats: 2 }, { at: 6, step: 0, beats: 3 },
        ] }, 'Waltz', 100, 3);
        const track = phraseTrack(toRhythm(waltz), { beat: true });
        expect(track.schedule.beatSeconds).toBeCloseTo(0.6, 12);
        expect(track.hits.filter((h) => h.kind === 'count-in').map((h) => h.sound)).toEqual(['accent', 'click', 'click']);
        const beats = track.hits.filter((h) => h.kind === 'beat');
        expect(beats.filter((h) => h.sound === 'accent').map((h) => h.beat - 3)).toEqual([0, 3, 6]);
        expect(notes(track).map((h) => +(h.at - 1.8).toFixed(9) || 0)).toEqual([0, 1.8, 2.4, 3.6]);
        expect(notes(track).map((h) => +h.seconds!.toFixed(9))).toEqual([3 * 0.6 * 0.88, 0.6 * 0.88, 2 * 0.6 * 0.88, 3 * 0.6 * 0.88].map((s) => +s.toFixed(9)));
    });

    it('hums by how long each sound lasts, not how long its event is, and sounds inside a beat where a rhythm has them', () => {
        // Two sounds of a beat each in a two-beat event: nothing to hold, so clapped.
        expect(phraseTrack(rhythmOf([{ beats: 2, onsets: [[0, 1], [1, 1]] }]), { beat: false }).voice).toBe('clap');
        // A sound of two beats after one of a beat: hummed, each to its own length.
        const held = phraseTrack(rhythmOf([{ beats: 3, onsets: [[0, 1], [1, 1]] }]), { beat: false });
        expect(held.voice).toBe('hum');
        expect(notes(held).map((h) => h.seconds)).toEqual([0.88, 2 * 0.88]);
        // Quavers: two sounds in the beat, half a beat apart.
        const quavers = phraseTrack(rhythmOf([{ beats: 1, onsets: [[0, 1], [1, 2]] }, { beats: 1, onsets: [[0, 1]] }]), { beat: false });
        expect(notes(quavers).map((h) => [h.at - 4, h.beat - 4])).toEqual([[0, 0], [0.5, 0.5], [1, 1]]);
        // A sound of a sixteenth of a beat before a long one is still hummed for Rhythm's least, 0.08 s, so it is heard.
        const grace = phraseTrack(rhythmOf([{ beats: 2, onsets: [[0, 1], [1, 16]] }]), { beat: false });
        expect(notes(grace).map((h) => h.seconds)).toEqual([0.08, expect.closeTo(31 / 16 * 0.88, 12)]);
    });

    it('a rhythm with no count-in starts on its first note; a rest makes no sound at all', () => {
        const track = phraseTrack(rhythmOf([{ beats: 1, onsets: [] }, { beats: 1, onsets: [[0, 1]] }], { countIn: 0 }), { beat: false });
        expect(track.hits.map((h) => [h.kind, h.at])).toEqual([['note', 1]]);
        expect(peak(span(track.samples, 0, 1))).toBe(0);
    });

    it('reads the phrase and never changes it', () => {
        const rhythm = deepFreeze(toRhythm(fixture()));
        const before = structuredClone(rhythm);
        phraseTrack(rhythm, { beat: true });
        expect(rhythm).toEqual(before);
    });
});

describe('beatCellsOf: each beat struck, held or resting, bar by bar', () => {
    it('the gate fixture: the F sharp held over the barline, the rest on bar 2 beat 2', () => {
        const cells = beatCellsOf(toRhythm(fixture()));
        if (cells.ok === false) throw new Error(cells.problem);
        expect(cells.beats).toBe(8);
        expect(cells.bars.map((b) => b.bar)).toEqual([1, 2]);
        expect(kindsOf(cells.bars)).toEqual([['strike', 'strike', 'hold', 'strike'], ['hold', 'rest', 'strike', 'hold']]);
        const [one, two] = cells.bars;
        expect(one.cells.map((c) => [c.bar, c.beat])).toEqual([[1, 1], [1, 2], [1, 3], [1, 4]]);
        expect(two.cells[0]).toEqual({ bar: 2, beat: 1, kind: 'hold', event: 'note-3', from: { bar: 1, beat: 4 } });
        expect(two.cells[1]).toEqual({ bar: 2, beat: 2, kind: 'rest', event: 'note-4' });
        expect(one.cells[2]).toEqual({ bar: 1, beat: 3, kind: 'hold', event: 'note-2', from: { bar: 1, beat: 2 } });
    });

    it('every event of the source is there, in order, with as many beats as it lasts, and a strike for each note', () => {
        const pitch = fixture();
        const cells = beatCellsOf(toRhythm(pitch));
        if (cells.ok === false) throw new Error(cells.problem);
        const all = cells.bars.flatMap((b) => b.cells);
        expect([...new Set(all.map((c) => c.event))]).toEqual(pitch.events.map((e) => e.id));
        for (const e of pitch.events) expect(all.filter((c) => c.event === e.id), e.id).toHaveLength(e.beats);
        expect(all.filter((c) => c.kind === 'strike').map((c) => c.event)).toEqual(pitch.events.filter((e) => e.degree !== null).map((e) => e.id));
    });

    it('bars of three and of two, as the tune is written, the stave\'s last bar filled with rests', () => {
        const waltz = beatCellsOf(toRhythm(musicOf({ time: 3, tonic: 60, colours: false, names: true, notes: [
            { at: 0, step: 0, beats: 2 }, { at: 2, step: 1, beats: 2 }, { at: 4, step: null, beats: 1 }, { at: 5, step: 2, beats: 1 },
        ] }, 'Waltz', 100, 3)));
        if (waltz.ok === false) throw new Error(waltz.problem);
        expect(kindsOf(waltz.bars)).toEqual([['strike', 'hold', 'strike'], ['hold', 'rest', 'strike']]);
        expect(waltz.bars[1].cells[0].from).toEqual({ bar: 1, beat: 3 });

        const march = beatCellsOf(toRhythm(musicOf({ time: 2, tonic: 60, colours: false, names: true, notes: [
            { at: 0, step: 0, beats: 3 }, { at: 3, step: 1, beats: 1 }, { at: 4, step: 2, beats: 1 },
        ] }, 'March', 80, 2)));
        if (march.ok === false) throw new Error(march.problem);
        expect(kindsOf(march.bars)).toEqual([['strike', 'hold'], ['hold', 'strike'], ['strike', 'rest']]);
        expect(march.bars.map((b) => b.cells.length)).toEqual([2, 2, 2]);
        expect(march.beats).toBe(6);

        const filled = beatCellsOf(toRhythm(musicOf({ ...FIXTURE, notes: [{ at: 0, step: 0, beats: 4 }, { at: 4, step: 1, beats: 2 }] }, 'Filled', 80, 4)));
        if (filled.ok === false) throw new Error(filled.problem);
        expect(kindsOf(filled.bars)).toEqual([['strike', 'hold', 'hold', 'hold'], ['strike', 'hold', 'rest', 'rest']]);
    });

    it('a short last bar where music made elsewhere ends: its beats are the bar\'s, no rests added', () => {
        const short = beatCellsOf(rhythmOf([{ beats: 4, onsets: [[0, 1]] }, { beats: 2, onsets: [[0, 1]] }]));
        if (short.ok === false) throw new Error(short.problem);
        expect(kindsOf(short.bars)).toEqual([['strike', 'hold', 'hold', 'hold'], ['strike', 'hold']]);
        expect(short.beats).toBe(6);
        const march = beatCellsOf(rhythmOf([{ beats: 3, onsets: [[0, 1]] }, { beats: 1, onsets: [[0, 1]] }, { beats: 1, onsets: [[0, 1]] }], { beatsPerBar: 2 }));
        if (march.ok === false) throw new Error(march.problem);
        expect(kindsOf(march.bars)).toEqual([['strike', 'hold'], ['hold', 'strike'], ['strike']]);
    });

    it('silence before a sound in its event is a rest, and each sound in an event holds until the next', () => {
        const cells = beatCellsOf(rhythmOf([{ beats: 2, onsets: [[1, 1]] }, { beats: 4, onsets: [[0, 1], [2, 1]] }], { beatsPerBar: 3 }));
        if (cells.ok === false) throw new Error(cells.problem);
        expect(kindsOf(cells.bars)).toEqual([['rest', 'strike', 'strike'], ['hold', 'strike', 'hold']]);
        expect(cells.bars[1].cells.map((c) => c.from)).toEqual([{ bar: 1, beat: 3 }, undefined, { bar: 2, beat: 2 }]);
    });

    it('says, in musical words, what it cannot show, and shows nothing then', () => {
        expect(beatCellsOf(rhythmOf([{ beats: 1, onsets: [[0, 1]] }], { beatsPerBar: 5 }))).toEqual({
            ok: false, problem: 'This view shows bars of 2, 3 or 4 beats, and this tune has 5 beats in a bar.',
        });
        expect(beatCellsOf(rhythmOf([{ beats: 1, onsets: [[0, 1]] }], { beatsPerBar: 1 }))).toMatchObject({ ok: false });
        expect(beatCellsOf(rhythmOf([{ beats: 4, onsets: [] }, { beats: 2, onsets: [] }]))).toEqual({
            ok: false, problem: 'This tune has no notes yet, so it has no rhythm to practise.',
        });
        // A sound half way through the second beat of an event that starts on bar 1, beat 3: bar 1, beat 4.
        expect(beatCellsOf(rhythmOf([{ beats: 2, onsets: [[0, 1]] }, { beats: 2, onsets: [[0, 1], [3, 2]] }]))).toEqual({
            ok: false, problem: 'Bar 1, beat 4 has a sound part of the way through the beat. This view shows whole beats only.',
        });
        expect(beatCellsOf(rhythmOf([{ beats: 4, onsets: [[0, 1]] }, { beats: 1, onsets: [[0, 1], [1, 2]] }]))).toEqual({
            ok: false, problem: 'Bar 2, beat 1 has a sound part of the way through the beat. This view shows whole beats only.',
        });
    });

    it('reads the rhythm and never changes it', () => {
        const rhythm = deepFreeze(toRhythm(fixture()));
        const before = structuredClone(rhythm);
        expect(beatCellsOf(rhythm).ok).toBe(true);
        expect(rhythm).toEqual(before);
    });
});
