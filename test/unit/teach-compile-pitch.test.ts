// The Pitch set compiler (src/teach/compile-pitch.ts, pitch-cards.ts): a tune and a card set in, a See Song project and its
// two tracks out.

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, mixHits, peakOf } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { AssetStore } from '../../src/assets';
import { frequencyOf, PITCH_VERSION, PitchError, type PitchDefinition, type PitchEvent } from '../../src/music/pitch';
import { schedule } from '../../src/music/rhythm';
import { toRhythm } from '../../src/music/pitch';
import { loadProject, migrate, sameProject, serialize, type ProjectModel } from '../../src/project';
import { NoArtError, NoCardError, type CardArt, type CardSet } from '../../src/teach/cards';
import { GENERATED_AT, TILE_SIDE } from '../../src/teach/compile';
import { compilePitch, pitchHitsOf } from '../../src/teach/compile-pitch';
import { BELL_CARDS, cardForNote, noteKey } from '../../src/teach/pitch-cards';
import { loudestFrequency } from './fft';

const note = (id: string, degree: number | null, octave = 0, beats = 1): PitchEvent => ({ id, degree, octave, beats });
const STAIRCASE: PitchDefinition = {
    version: PITCH_VERSION, id: 'staircase-test', title: 'Staircase test', tempo: 70, beatsPerBar: 4, countIn: 4, tonic: 60,
    events: [1, 2, 3, 4, 5, 6, 7, 1].map((d, i) => note(`n${i + 1}`, d, i === 7 ? 1 : 0)).concat([note('rest', null), note('do-again', 1)]),
};

const fakeJpeg = (tag: string): CardArt => ({ mime: 'image/jpeg', bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(tag)]) });
const ART: Record<string, CardArt> = Object.fromEntries(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high', 'shh'].map((id) => [id, fakeJpeg(id)]));
const int16s = (wav: Uint8Array): Int16Array => new Int16Array(wav.buffer.slice(wav.byteOffset + WAV_HEADER_BYTES, wav.byteOffset + wav.byteLength));
const sha256 = (bytes: Uint8Array) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

describe('the bell cards', () => {
    it('one card for each degree, a crowned high do, and the Shh card for a rest', () => {
        expect([1, 2, 3, 4, 5, 6, 7].map((d) => cardForNote(BELL_CARDS, { id: 'x', degree: d, octave: 0 }).id)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti']);
        expect(cardForNote(BELL_CARDS, { id: 'x', degree: 1, octave: 1 }).id).toBe('do-high');
        expect(cardForNote(BELL_CARDS, { id: 'x', degree: null, octave: 0 }).id).toBe('shh');
        expect(noteKey({ degree: 3, octave: 0 })).toBe('3:0');
    });
    it('says which event has no card (the octave above the high do, and a name that is only inherited)', () => {
        expect(() => cardForNote(BELL_CARDS, { id: 'tall', degree: 2, octave: 2 })).toThrow(NoCardError);
        const empty: CardSet = { id: 'none', title: 'None', cards: {} };
        expect(() => cardForNote(empty, { id: 'x', degree: 1, octave: 0 })).toThrow(/none/);
        const inherited: CardSet = { id: 'inh', title: 'Inherited', cards: Object.create({ '1:0': { id: 'do', name: 'Do', says: 'do' } }) };
        expect(() => cardForNote(inherited, { id: 'x', degree: 1, octave: 0 })).toThrow(NoCardError);
    });
});

describe('a Pitch set', () => {
    const made = compilePitch({ definition: STAIRCASE, cards: BELL_CARDS, art: ART });

    it('one square tile for each different card, in the order they are first used, and one step for each note', () => {
        expect(made.cards.map((c) => c.id)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high', 'shh']);
        const page = made.project.pages[0];
        expect(page.symbols).toHaveLength(9);
        for (const t of page.symbols) expect([t.width, t.height]).toEqual([TILE_SIDE, TILE_SIDE]);
        expect(made.project.globalSequence).toHaveLength(STAIRCASE.events.length);
        // do (the first and the last) is the same tile both times, so a tile is drawn once
        const seq = made.project.globalSequence.map((s: { sym: number }) => s.sym);
        expect(seq).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 0]);
        expect(made.project.date).toBe(GENERATED_AT);
    });

    it('is exactly timed: each step ends where the next begins, on the beat grid, and a rest is a step with the Shh card', () => {
        const sched = schedule(toRhythm(STAIRCASE));
        const beat = 60 / STAIRCASE.tempo;
        sched.events.forEach((e, i) => {
            expect(e.start).toBeCloseTo((4 + i) * beat, 12);
            if (i > 0) expect(e.start).toBe(sched.events[i - 1].end);
        });
        const timings = made.project.timings as { st: number; et: number }[];
        timings.forEach((t, i) => { expect(t.st).toBeCloseTo(sched.events[i].start, 9); expect(t.et).toBeCloseTo(sched.events[i].end, 9); });
        expect(made.project.pages[0].symbols[8]).toBeDefined();
    });

    it('opens through the loader with nothing repaired, and migrates to itself', async () => {
        const migrated = migrate(made.project);
        expect(migrated.ok).toBe(true);
        expect(migrated.issues).toEqual([]);
        const seen: ProjectModel[] = [];
        const outcome = await loadProject({ json: made.project }, new AssetStore(), {
            prepare: async (model) => model,
            commit: (model) => { seen.push(model); },
        });
        expect(outcome.ok).toBe(true);
        expect(outcome.ok && outcome.issues).toEqual([]);
        expect(seen).toHaveLength(1);
        expect(seen[0].title).toBe('Staircase test');
        expect(sameProject(serialize(seen[0], { date: GENERATED_AT }), made.project)).toBe(true);
    });

    it('Backing is the beat alone; Full is the beat and the bells: Full minus Backing is the bells, at lag 0, with no clipping', () => {
        const { clicks, bells, seconds } = pitchHitsOf(STAIRCASE);
        const back = int16s(made.backing), full = int16s(made.full);
        expect(back.length).toBe(full.length);
        expect(back.length).toBe(Math.round(seconds * SAMPLE_RATE));
        const bellsOnly = mixHits(bells, seconds);
        let worst = 0;
        for (let i = 0; i < full.length; i++) worst = Math.max(worst, Math.abs(full[i] - back[i] - Math.round(Math.max(-1, Math.min(1, bellsOnly[i])) * 32767)));
        expect(worst).toBeLessThanOrEqual(2);       // one step of rounding on each of the two tracks
        expect(peakOf(full) / 32768).toBeLessThan(1);
        let top = 0;
        for (let i = 0; i < full.length; i++) top = Math.max(top, Math.abs(full[i]));
        expect(top).toBeLessThan(32767);
        expect(clicks.length).toBe(schedule(toRhythm(STAIRCASE)).clicks.length);
        expect(bells).toHaveLength(9);              // nine sung notes, one rest
    });

    it('every bell is at its own pitch, within 0.5%, found in the Full track at the time of its note', () => {
        const sched = schedule(toRhythm(STAIRCASE));
        const full = int16s(made.full);
        STAIRCASE.events.forEach((e, i) => {
            const hz = frequencyOf(STAIRCASE, e);
            if (hz === null) return;
            const from = Math.round(sched.events[i].start * SAMPLE_RATE);
            // The window is one beat long and sits on the note, so it holds that bell and the tail of the one before it.
            const window = Array.from(full.subarray(from, from + Math.round(SAMPLE_RATE * 0.85)), (v) => v / 32768);
            expect(Math.abs(loudestFrequency(window, SAMPLE_RATE, 150, 1200) / hz - 1), `${e.id} ${hz.toFixed(2)} Hz`).toBeLessThan(0.005);
        });
    });

    it('rings out: the last bell is not cut, and the tracks end silent', () => {
        const full = int16s(made.full);
        let tail = 0;
        for (let i = full.length - 200; i < full.length; i++) tail = Math.max(tail, Math.abs(full[i]));
        expect(tail).toBeLessThan(40);
    });

    it('asset ids are the SHA-256 of the two tracks, and the same set is the same bytes every time', () => {
        expect(made.project.audio).toMatchObject({ full: sha256(made.full), backing: sha256(made.backing) });
        const again = compilePitch({ definition: STAIRCASE, cards: BELL_CARDS, art: ART });
        expect(sha256(again.full)).toBe(sha256(made.full));
        expect(JSON.stringify(again.project)).toBe(JSON.stringify(made.project));
    });
});

describe('what changes and what does not', () => {
    const make = (def: PitchDefinition, art = ART) => compilePitch({ definition: def, cards: BELL_CARDS, art });
    const strip = (p: { timings?: unknown; audio?: unknown; assets?: unknown; sources?: unknown }) => { const { timings, audio, assets, sources, ...rest } = JSON.parse(JSON.stringify(p)); return rest; };

    it('another tempo changes timings and audio only: tiles, steps and ids stay', () => {
        const a = make(STAIRCASE), b = make({ ...STAIRCASE, tempo: 90 });
        expect(strip(b.project)).toEqual(strip(a.project));
        expect(sha256(b.full)).not.toBe(sha256(a.full));
        expect(JSON.stringify(b.project.timings)).not.toBe(JSON.stringify(a.project.timings));
    });
    it('another tonic changes the pitches and the audio, and not the degrees, durations, steps or ids', () => {
        const a = make(STAIRCASE), b = make({ ...STAIRCASE, tonic: 62 });
        expect(strip(b.project)).toEqual(strip(a.project));
        expect(JSON.stringify(b.project.timings)).toBe(JSON.stringify(a.project.timings));
        expect(sha256(b.full)).not.toBe(sha256(a.full));
        expect(sha256(b.backing)).toBe(sha256(a.backing));       // the beat is the same
        const hz = (def: PitchDefinition) => frequencyOf(def, def.events[0])!;
        expect(hz({ ...STAIRCASE, tonic: 62 }) / hz(STAIRCASE)).toBeCloseTo(2 ** (2 / 12), 12);
    });
    it('other cards change the pictures only', () => {
        const alt: CardSet = { id: 'alt', title: 'Alt', cards: Object.fromEntries(Object.entries(BELL_CARDS.cards).map(([k, c]) => [k, { ...c, id: `alt-${c.id}` }])) };
        const altArt = Object.fromEntries(Object.entries(ART).map(([id, v]) => [`alt-${id}`, { ...v, bytes: Uint8Array.from([...v.bytes, 1]) }]));
        const a = make(STAIRCASE), b = compilePitch({ definition: STAIRCASE, cards: alt, art: altArt });
        expect(b.project.globalSequence).toEqual(a.project.globalSequence);
        expect(JSON.stringify(b.project.timings)).toBe(JSON.stringify(a.project.timings));
        expect(sha256(b.full)).toBe(sha256(a.full));
        expect(JSON.stringify(b.project.pages)).not.toBe(JSON.stringify(a.project.pages));
    });
});

describe('what it refuses', () => {
    it('an invalid tune (PitchError), a note with no card (NoCardError) and a card with no picture (NoArtError)', () => {
        expect(() => compilePitch({ definition: { ...STAIRCASE, tempo: 400 }, cards: BELL_CARDS, art: ART })).toThrow(PitchError);
        const high = { ...STAIRCASE, events: [note('a', 2, 2)] };
        expect(() => compilePitch({ definition: high, cards: BELL_CARDS, art: ART })).toThrow(NoCardError);
        const { mi: _mi, ...missing } = ART;
        expect(() => compilePitch({ definition: STAIRCASE, cards: BELL_CARDS, art: missing })).toThrow(NoArtError);
        expect(() => compilePitch({ definition: STAIRCASE, cards: BELL_CARDS, art: { ...ART, mi: { mime: 'image/jpeg', bytes: Uint8Array.from([1, 2, 3, 4]) } } })).toThrow(NoArtError);
    });
});
