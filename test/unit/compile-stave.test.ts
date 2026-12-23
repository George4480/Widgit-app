// A tune written on the stave made into a video (src/teach/compile-stave.ts): one cue a beat, each a box of the board,
// over a picture of each line of stave the tune reaches, timed from the tempo; its music kept in its key and time.
import { describe, expect, it } from 'vitest';
import { lanesStart } from '../../src/teach/board-lanes';
import { sha256Bytes, toHex } from '../../src/assets/sha256';
import { SAMPLE_RATE } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { PITCH_LIMITS, frequencyOfMidi } from '../../src/music/pitch';
import {
    MAX_EVENTS, MAX_TUNE_BEATS, NEW_TUNE, STAVE_KEYS, STAVE_PAGE, boxOf, fits, layoutOf, lineBandOf, midiOfStep, staveKeyOf, tuneOf, write,
    type BeatsPerBar, type StaveTune,
} from '../../src/notation/stave-board';
import { defaultGrid, defaultScaffold, defaultStyle, migrate, readResources, type Issue } from '../../src/project';
import { BoardError, compileBoard } from '../../src/teach/compile-board';
import { PICTURE_SCALE, compileStave, musicOf, onPictureGrid, stavePlaces, staveMusicOf, type StavePlace } from '../../src/teach/compile-stave';

/** A picture that says where it is, so a test can tell which picture went where. */
const picture = (p: StavePlace) => `data:image/png;base64,${p.kind}${p.page}x${p.n}`;
const C = -2, D = -1, E = 0, F = 1, G = 2;
/** A tune from [step, beats] pairs, each written after the last; a null step is a rest. */
function tuneFrom(notes: [number | null, number][], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of notes) { t = write(t, at, step, beats); at += step === null ? 1 : beats; }
    return t;
}
const make = (tune: StaveTune, over: Partial<Parameters<typeof compileStave>[0]> = {}) => compileStave({ title: 'My tune', tune, tempo: 60, picture, ...over });

const samples = (wav: Uint8Array): Float64Array => {
    const v = new DataView(wav.buffer, wav.byteOffset);
    const out = new Float64Array(Math.floor((wav.length - WAV_HEADER_BYTES) / 2));
    for (let i = 0; i < out.length; i++) out[i] = v.getInt16(WAV_HEADER_BYTES + i * 2, true) / 32768;
    return out;
};
/** The strength of one frequency in a stretch of samples (the Goertzel algorithm). */
function strength(x: Float64Array, from: number, to: number, hz: number): number {
    const w = (2 * Math.PI * hz) / SAMPLE_RATE, coeff = 2 * Math.cos(w);
    let s1 = 0, s2 = 0;
    for (let i = Math.floor(from * SAMPLE_RATE); i < Math.floor(to * SAMPLE_RATE); i++) { const s = x[i] + coeff * s1 - s2; s2 = s1; s1 = s; }
    return Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2);
}
/** The note heard strongest in the Full track from `from` to `to` seconds, as a MIDI number. */
const loudest = (wav: Uint8Array, from: number, to: number) => {
    const full = samples(wav);
    return Array.from({ length: 30 }, (_, i) => 50 + i).map((midi) => ({ midi, s: strength(full, from, to, frequencyOfMidi(midi)) })).sort((a, b) => b.s - a.s)[0].midi;
};

describe('the video of a tune written on the stave', () => {
    it('lights one box a beat: a crotchet one box, a minim two, a dotted minim three, a semibreve four, each a beat at the tempo, then the rests that fill the last bar', () => {
        const made = make(tuneFrom([[C, 1], [D, 2], [E, 3], [F, 4]]));
        // Ten beats of notes, ending on beat 3 of bar 3: two rests fill it.
        expect(made.timed).toBe(12);
        // After the four-beat count-in at 60, one second a beat, each box ending where the next begins.
        expect(made.project.timings.map((t) => [t.st, t.et])).toEqual(Array.from({ length: 12 }, (_, i) => [4 + i, 5 + i]));
        expect(made.project.timings.every((t) => t.dir === '')).toBe(true);
        // The beat goes on through those rests, a click on each, and the tracks last to the end of the bar.
        const backing = samples(made.backing);
        const peak = (s: number) => Math.max(...backing.slice(s * SAMPLE_RATE, s * SAMPLE_RATE + 2000).map(Math.abs));
        expect(peak(14)).toBeGreaterThan(0.05);
        expect(peak(15)).toBeGreaterThan(0.05);
        expect(made.seconds).toBeGreaterThanOrEqual(16);
    });

    it('each cue is its beat\'s box: the box\'s place on the board and its picture, over the picture of its line', () => {
        const tune = tuneFrom([[C, 1], [E, 2], [G, 1]]);
        const made = make(tune);
        const layout = layoutOf(4, STAVE_KEYS[0]);
        const [page] = made.project.pages;
        expect(made.project.pages).toHaveLength(1);
        // The line first, so its boxes are drawn over it; then the boxes, in the order of the beats.
        expect(page.symbols.map((s) => s.customImageBase64)).toEqual([picture({ kind: 'line', page: 0, n: 0, rect: lineBandOf(0) }), ...[0, 1, 2, 3].map((i) => picture({ kind: 'box', page: 0, n: i, rect: boxOf(layout, i).rect }))]);
        expect(page.symbols[0]).toMatchObject(onPictureGrid(lineBandOf(0)));
        for (let i = 0; i < 4; i++) expect(page.symbols[1 + i]).toMatchObject(onPictureGrid(boxOf(layout, i).rect));
        expect(made.project.globalSequence.map((s) => [s.page, s.sym])).toEqual([[0, 1], [0, 2], [0, 3], [0, 4]]);
        expect(page).toMatchObject({ width: STAVE_PAGE.width, height: STAVE_PAGE.height });
    });

    it('an empty box before a note is a rest, lit in its turn, as is each rest that fills the last bar; the boxes after that bar are not in the video', () => {
        let tune = write(NEW_TUNE, 0, C, 1);
        tune = write(tune, 2, E, 1);
        const made = make(tune);
        expect(made.timed).toBe(4);
        expect(made.project.resources?.[0].definition.events.map((e) => ('degree' in e ? e.degree : 'rhythm'))).toEqual([1, null, 3, null]);
        // A rest written at the end of its bar is the same video: the bar is whole either way.
        const ending = make(tuneFrom([[C, 1], [null, 1]]));
        expect(ending.timed).toBe(4);
        expect(ending.project.timings).toEqual(make(tuneFrom([[C, 1]])).project.timings);
        // A tune that ends on a bar line ends there, in each time.
        expect(make(tuneFrom([[C, 4]])).timed).toBe(4);
        expect(make(tuneFrom([[C, 3]], { time: 3 })).timed).toBe(3);
        expect(make(tuneFrom([[C, 2]], { time: 2 })).timed).toBe(2);
    });

    it('takes in only the lines the tune reaches, and a page for each page it reaches', () => {
        const layout = layoutOf(4, STAVE_KEYS[0]);
        // 20 beats: the first line's 16 and 4 of the second.
        const two = make(tuneFrom(Array.from({ length: 5 }, () => [G, 4] as [number, number])));
        expect(two.project.pages[0].symbols.slice(0, 2)).toEqual([expect.objectContaining(onPictureGrid(lineBandOf(0))), expect.objectContaining(onPictureGrid(lineBandOf(1)))]);
        expect(two.project.pages[0].symbols).toHaveLength(2 + 20);
        expect(two.project.globalSequence[0]).toMatchObject({ page: 0, sym: 2 });
        // 97 beats: a whole page of six lines (96 beats), then on the second page bar 25, its note and the three rests that fill it.
        const tune = tuneFrom([...Array.from({ length: 24 }, () => [G, 4] as [number, number]), [C, 1]]);
        const pages = stavePlaces(tune);
        expect(pages.map((p) => p.filter((q) => q.kind === 'line').map((q) => q.n))).toEqual([[0, 1, 2, 3, 4, 5], [0]]);
        expect(pages[1]).toEqual([
            { kind: 'line', page: 1, n: 0, rect: onPictureGrid(lineBandOf(0)) },
            ...[96, 97, 98, 99].map((n) => ({ kind: 'box', page: 1, n, rect: onPictureGrid(boxOf(layout, n).rect) })),
        ]);
        const made = make(tune);
        expect(made.project.pages).toHaveLength(2);
        expect(made.project.globalSequence.at(-1)).toMatchObject({ page: 1, sym: 4 });
        expect(made.timed).toBe(100);
    });

    it('is seen three ways at once: it opens in the lanes (as its sheet, until 23 December 2026)', () => {
        const made = make(tuneFrom([[C, 1]]));
        expect(made.project.styleConfig).toMatchObject({ presentationMode: 'lanes', sheetMode: true });
        expect(made.project.styleConfig).toEqual(lanesStart());
        // The lanes can always show a tune as the stave makes it, and say so to the page.
        expect(made.lanes).toEqual({ ok: true, why: '' });
        expect(made.project.currentView).toBe('result-view');
    });

    it('a board made again keeps the settings it is given, and its marks stay on their boxes', () => {
        const settings = { style: { ...defaultStyle(), presentationMode: 'spotlight' as const }, grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0.25, view: 'result-view' };
        const tune = tuneFrom([[C, 1], [D, 1], [E, 1], [F, 1]]);
        // The video's cues are the boxes, tiles 1 to 4 of the page (its line is tile 0).
        const order = [1, 2, 3, 4].map((tile) => ({ page: 0, tile }));
        const none = { entries: [-1, -1, -1], starts: [0, 0, 0], ends: [-1, -1, -1], loopStart: -1, loopEnd: -1 };
        const again = make(tune, { settings, marks: { round: { start: 1, end: 3 }, canon: { ...none, entries: [2, -1, -1] }, order, list: order } });
        expect(again.project.styleConfig.presentationMode).toBe('spotlight');
        expect(again.project.latencyOffset).toBe(0.25);
        expect(again.project.round).toEqual({ start: 1, end: 3 });
        expect(again.project.styleConfig.canonEntries).toEqual([2, -1, -1]);
        expect(again.cleared).toEqual([]);
        // A mark on the picture of the line, which is no cue, is cleared and said.
        const lost = make(tune, { marks: { round: { start: 0, end: 1 }, canon: none, order: [{ page: 0, tile: 0 }, ...order.slice(1)], list: order } });
        expect(lost.project.round).toEqual({ start: -1, end: -1 });
        expect(lost.cleared).toEqual([{ mark: 'round', why: 'removed' }]);
        expect(make(tune).project.round).toEqual({ start: -1, end: -1 });
    });

    it('opens cleanly, the same each time it is made', () => {
        const tune = tuneFrom([[C, 2], [null, 1], [G, 1]], { tonic: 55, time: 3, colours: true });
        const made = make(tune);
        const migrated = migrate(made.project);
        expect(migrated.ok && migrated.issues).toEqual([]);
        expect(JSON.stringify(make(tune).project)).toBe(JSON.stringify(made.project));
        expect(make(tune).full).toEqual(made.full);
        // Dated as it is made, where the maker says when.
        expect(make(tune, { date: '2026-12-20T10:00:00.000Z' }).project.date).toBe('2026-12-20T10:00:00.000Z');
    });
});

describe('the music of a tune written on the stave', () => {
    it('is kept in its key and time, with how its notes are shown, so it opens on the stave as it was written', () => {
        const tune = tuneFrom([[G, 2], [null, 1], [C, 1], [5, 3]], { tonic: 55, time: 3, colours: true, names: false });
        const made = make(tune, { sound: 'xylophone', beat: false, countIn: 3, tempo: 72 });
        const issues: Issue[] = [];
        const [music] = readResources(made.project.resources, issues) ?? [];
        expect(issues).toEqual([]);
        expect(music).toMatchObject({ id: 'board', kind: 'pitch', set: 'notation', sound: { sound: 'xylophone', beat: false }, stave: { colours: true, names: false } });
        expect(music.definition).toMatchObject({ tempo: 72, countIn: 3, beatsPerBar: 3, tonic: 55 });
        // In G (do the G below middle C), the G on the stave is do an octave up, middle C fa, and the C above fa an octave up;
        // its seven beats end on beat 1 of bar 3, and two rests fill it.
        expect(music.definition.events.map((e) => ('degree' in e ? [e.degree, e.octave, e.beats] : []))).toEqual([[1, 1, 2], [null, 0, 1], [4, 0, 1], [4, 1, 3], [null, 0, 1], [null, 0, 1]]);
        // The music written back on the stave is the tune.
        expect(tuneOf(music.definition as Parameters<typeof tuneOf>[0], music.stave)).toEqual({ ...tune, notes: tune.notes.map((n) => ({ ...n })) });
    });

    it('an unknown sound is recorded as the sound the tracks were made with: a bell', () => {
        const made = make(tuneFrom([[C, 1]]), { sound: 'kazoo' });
        expect(made.project.resources?.[0].sound).toEqual({ sound: 'bell', beat: true });
    });

    it('musicOf numbers the events, the rests that fill the last bar too, and says why a tune cannot be music', () => {
        const def = musicOf(tuneFrom([[C, 1], [E, 1]]), 'T', 80, 4);
        expect(def.events.map((e) => e.id)).toEqual(['note-1', 'note-2', 'note-3', 'note-4']);
        expect(() => musicOf(tuneFrom([[C, 1]]), 'T', 400, 4)).toThrow(BoardError);
    });
});

describe('the sound of a tune written on the stave', () => {
    it('each note sounds at its pitch in the board\'s key, the key signature included (F sharp in G, B flat in F)', () => {
        const B = 4;
        for (const key of STAVE_KEYS) {
            const made = make(tuneFrom([[F, 1], [B, 1], [5, 1]], { tonic: key.tonic }));
            expect(loudest(made.full, 4.05, 4.95), `F's space in ${key.name}`).toBe(midiOfStep(F, key));
            expect(loudest(made.full, 5.05, 5.95), `B's line in ${key.name}`).toBe(midiOfStep(B, key));
            expect(loudest(made.full, 6.05, 6.95), `the C above in ${key.name}`).toBe(midiOfStep(5, key));
        }
        expect(midiOfStep(F, staveKeyOf(55)!)).toBe(66);
        expect(midiOfStep(B, staveKeyOf(53)!)).toBe(70);
        expect(midiOfStep(B, staveKeyOf(60)!)).toBe(71);
    });

    it('a note held over a bar line sounds once: nothing is struck again where it is written again', () => {
        // The owner, 22 December 2026: a note held over a bar line goes on "without any second audible attack". G for
        // three beats, then A from the bar's last beat, held two: on the stave two heads, tied; in the rhythm two cards.
        // At 60 beats a minute after a count-in of four, the A is struck at 7 s and the bar line is at 8 s.
        const A = 3, a = frequencyOfMidi(69);
        const held = samples(make(tuneFrom([[G, 3], [A, 2]]), { beat: false }).full);
        expect(strength(held, 7.0, 7.3, a), 'struck at 7 s').toBeGreaterThan(3 * strength(held, 6.7, 7.0, a));
        // At the bar line the bell is dying away: weaker just after than just before.
        expect(strength(held, 8.0, 8.3, a), 'nothing struck at the bar line').toBeLessThan(strength(held, 7.7, 8.0, a));
        // The same two beats written as two notes are struck twice, and the same measure hears it.
        const twice = samples(make(tuneFrom([[G, 3], [A, 1], [A, 1]]), { beat: false }).full);
        expect(strength(twice, 8.0, 8.3, a), 'two notes: struck again').toBeGreaterThan(strength(twice, 7.7, 8.0, a));
    });

    it('a rest is silent, and the boxes keep the beat', () => {
        const made = make(tuneFrom([[G, 1], [null, 1], [G, 1]]), { beat: false });
        const full = samples(made.full);
        const g = frequencyOfMidi(67);
        // The bell rings on into the rest, so the rest's beat is quieter than the notes' (a new bell starts the third).
        expect(strength(full, 6.0, 6.3, g)).toBeGreaterThan(strength(full, 5.7, 6.0, g));
    });

    it('the beat accents the first beat of each bar of the time chosen', () => {
        const peaks = (time: BeatsPerBar) => {
            const made = make(tuneFrom(Array.from({ length: 6 }, () => [C, 1] as [number, number]), { time }), { countIn: 0 });
            const backing = samples(made.backing);
            return Array.from({ length: 6 }, (_, beat) => Math.max(...backing.slice(beat * SAMPLE_RATE, beat * SAMPLE_RATE + 2000).map(Math.abs)));
        };
        const accents = (time: BeatsPerBar) => { const p = peaks(time); const top = Math.max(...p); return p.map((v) => v > top * 0.9); };
        expect(accents(3)).toEqual([true, false, false, true, false, false]);
        expect(accents(2)).toEqual([true, false, true, false, true, false]);
        expect(accents(4)).toEqual([true, false, false, false, true, false]);
    });

    it('the Backing track is the beat alone, the same whatever the notes', () => {
        const a = make(tuneFrom([[C, 1], [E, 1]])), b = make(tuneFrom([[G, 1], [D, 1]]));
        expect(a.backing).toEqual(b.backing);
        expect(a.full).not.toEqual(b.full);
    });

    it('the project names each track by its own bytes and file name', () => {
        const made = make(tuneFrom([[C, 1], [E, 1]]));
        const id = (bytes: Uint8Array) => `sha256:${toHex(sha256Bytes(bytes))}`;
        expect(made.project.audio).toEqual({ full: id(made.full), backing: id(made.backing) });
        // Listed in the order of their ids, as every project lists its assets.
        const records = [
            { id: id(made.full), kind: 'audio', bytes: made.full.length, name: made.fileNames.full },
            { id: id(made.backing), kind: 'audio', bytes: made.backing.length, name: made.fileNames.backing },
        ];
        expect(made.project.assets).toEqual(records.sort((a, b) => (a.id < b.id ? -1 : 1)));
        expect(made.project.sourceFiles).toMatchObject({ audioVocalName: made.fileNames.full, audioBackingName: made.fileNames.backing });
    });

    it('with the beat left out of the Full track, it is the notes alone, and the Backing track keeps the beat', () => {
        const tune = tuneFrom([[C, 1], [E, 1]]);
        const on = make(tune), off = make(tune, { beat: false });
        expect(off.backing).toEqual(on.backing);
        const loudness = (wav: Uint8Array) => samples(wav).slice(0, 4 * SAMPLE_RATE).reduce((top, v) => Math.max(top, Math.abs(v)), 0);
        // The count-in, before the first note: the beat in the Full track with it on, silence with it off.
        expect(loudness(on.full)).toBeGreaterThan(0.05);
        expect(loudness(off.full)).toBe(0);
        expect(loudness(off.backing)).toBeGreaterThan(0.05);
    });
});

describe('a tune that cannot be made into a video', () => {
    it('with no note, or only rests, it says to write a note first', () => {
        expect(() => make(NEW_TUNE)).toThrow(new BoardError('Write a note on the stave first.'));
        expect(() => make(tuneFrom([[null, 1], [null, 1]]))).toThrow(/^Write a note on the stave first\.$/);
    });

    it('the longest tunes the stave writes are music at every tempo and count-in the Audio panel offers', () => {
        const longest = {
            [`${MAX_TUNE_BEATS / 4} semibreves`]: tuneFrom(Array.from({ length: MAX_TUNE_BEATS / 4 }, () => [G, 4] as [number, number])),
            [`${MAX_EVENTS} crotchets`]: tuneFrom(Array.from({ length: MAX_EVENTS }, () => [G, 1] as [number, number])),
        };
        const { tempo: T, countIn: N } = PITCH_LIMITS;
        for (const [what, tune] of Object.entries(longest)) {
            expect(fits(tune), what).toBe(true);
            for (const tempo of [T.min, T.min + 1, 80, T.max]) {
                for (let countIn = N.min; countIn <= N.max; countIn++) {
                    expect(() => staveMusicOf(tune, { title: 'T', tempo, countIn }), `${what} at ${tempo}, count-in ${countIn}`).not.toThrow();
                }
            }
        }
        // A note more would start a bar more, which would not be, at the slowest tempo with the longest count-in: so the
        // stave stops at the end of beat 192.
        const over = write(Object.values(longest)[0], MAX_TUNE_BEATS, G, 1);
        expect(fits(over)).toBe(false);
        expect(() => staveMusicOf(over, { title: 'T', tempo: T.min, countIn: N.max })).toThrow(/300 seconds/);
    });

    it('too long at the tempo chosen, it says so, as any board too long does', () => {
        const long = tuneFrom(Array.from({ length: 64 }, () => [G, 4] as [number, number]));
        expect(() => make(long, { tempo: 40 })).toThrow(BoardError);
        expect(() => make(long, { tempo: 40 })).toThrow(/300 seconds/);
        expect(make(long, { tempo: 80 }).timed).toBe(256);
        // The same message a board of cards gives.
        let cards = '';
        try { compileBoard({ title: 'B', area: 'pitch', pages: [{ width: 794, height: 1123, tiles: Array.from({ length: 64 }, (_, i) => ({ x: (i % 8) * 90, y: Math.floor(i / 8) * 120, width: 80, height: 80, picture: 'data:,', card: 'staff-c4', beats: 4 })) }], tempo: 40 }); } catch (e) { cards = (e as Error).message; }
        let stave = '';
        try { make(long, { tempo: 40 }); } catch (e) { stave = (e as Error).message; }
        expect(stave).toBe(cards);
    });
});

describe('the pictures are cut on whole pixels', () => {
    it('every place is on the grid the pictures are cut on, each edge within a quarter of a page pixel of where the board draws it', () => {
        for (const time of [4, 3, 2] as BeatsPerBar[]) for (const key of STAVE_KEYS) {
            // Two notes far apart: every box of three pages between them and to the end of the last bar (252 beats are
            // whole bars of each time), and the lines of each page.
            const tune: StaveTune = { ...NEW_TUNE, time, tonic: key.tonic, notes: [{ at: 0, beats: 1, step: C }, { at: 250, beats: 1, step: C }] };
            const layout = layoutOf(time, key);
            const places = stavePlaces(tune).flat();
            expect(places.filter((p) => p.kind === 'box')).toHaveLength(252);
            for (const p of places) {
                const exact = p.kind === 'box' ? boxOf(layout, p.n).rect : lineBandOf(p.n);
                const { x, y, width, height } = p.rect;
                for (const v of [x, y, x + width, y + height]) expect(Number.isInteger(Math.round(v * PICTURE_SCALE * 1e6) / 1e6), `${p.kind} ${p.n}`).toBe(true);
                expect(Math.abs(x - exact.x)).toBeLessThanOrEqual(0.25);
                expect(Math.abs(y - exact.y)).toBeLessThanOrEqual(0.25);
                expect(Math.abs(x + width - (exact.x + exact.width))).toBeLessThanOrEqual(0.25);
                expect(Math.abs(y + height - (exact.y + exact.height))).toBeLessThanOrEqual(0.25);
            }
        }
    });

    it('a place already on the grid stays as it is; each edge goes to its nearest, so two places that meet still meet', () => {
        expect(onPictureGrid({ x: 10.5, y: 3, width: 20, height: 7.5 })).toEqual({ x: 10.5, y: 3, width: 20, height: 7.5 });
        expect(onPictureGrid({ x: 10.3, y: 3.2, width: 20.1, height: 7.1 })).toEqual({ x: 10.5, y: 3, width: 20, height: 7.5 });
        const left = onPictureGrid({ x: 1.1, y: 0, width: 2.3, height: 1 }), right = onPictureGrid({ x: 3.4, y: 0, width: 2.2, height: 1 });
        expect(left.x + left.width).toBe(right.x);
    });
});

describe('the tune kept as the board\'s music', () => {
    it('is what the video\'s project keeps: the tune in its key and time, the sound, the beat, and how the notes are shown', () => {
        const tune = tuneFrom([[G, 2], [null, 1], [E, 1]], { tonic: 55, time: 3, colours: true, names: false });
        const input = { title: 'My tune', tempo: 72, sound: 'xylophone', beat: false, countIn: 3 };
        const music = staveMusicOf(tune, input);
        expect(music).toEqual(readResources(make(tune, input).project.resources, [])?.[0]);
        expect(music).toMatchObject({ id: 'board', kind: 'pitch', set: 'notation', sound: { sound: 'xylophone', beat: false }, stave: { colours: true, names: false } });
        expect(music.definition).toMatchObject({ tempo: 72, countIn: 3, beatsPerBar: 3, tonic: 55 });
        expect(tuneOf(music.definition as Parameters<typeof tuneOf>[0], music.stave)).toEqual(tuneOf(musicOf(tune, 'My tune', 72, 3), { colours: true, names: false }));
    });

    it('with the sound unknown it is the bell, the beat on if not said, the count-in four; with no note there is no music yet', () => {
        const music = staveMusicOf(tuneFrom([[C, 1]]), { title: 'T', tempo: 60, sound: 'kazoo' });
        expect(music.sound).toEqual({ sound: 'bell', beat: true });
        expect(music.definition.countIn).toBe(4);
        expect(() => staveMusicOf(NEW_TUNE, { title: 'T', tempo: 60 })).toThrow(new BoardError('Write a note on the stave first.'));
        expect(() => staveMusicOf(tuneFrom([[null, 1]]), { title: 'T', tempo: 60 })).toThrow(BoardError);
    });
});
