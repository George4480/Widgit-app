// The Rhythm set compiler (src/teach/): a rhythm and a card set in, a See Song project and
// its two tracks out.

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, clap, mixHits, peakOf } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { RHYTHM_VERSION, RhythmError, schedule, shapeOf, type Fraction, type RhythmDefinition, type RhythmEvent } from '../../src/music/rhythm';
import { loadProject, migrate, sameProject, serialize, type ProjectModel } from '../../src/project';
import { AssetStore } from '../../src/assets';
import { FRUIT_CARDS, NoArtError, NoCardError, cardFor, type CardArt, type CardSet } from '../../src/teach/cards';
import { GENERATED_AT, TILE_SIDE, compile, hitsOf, toBase64 } from '../../src/teach/compile';

const event = (id: string, onsets: Fraction[], beats = 1): RhythmEvent => ({ id, beats, onsets });
const even = (n: number): Fraction[] => Array.from({ length: n }, (_, k) => [k, n] as Fraction);

const FRUITS: RhythmDefinition = {
    version: RHYTHM_VERSION, id: 'fruit-test', title: 'Fruit test', tempo: 70, beatsPerBar: 4, countIn: 4,
    events: [
        event('beet', even(1)), event('cherry', even(2)), event('pineapple', even(3)), event('avocado', even(4)), event('rest', []),
        event('beet-again', even(1)), event('cherry-again', even(2)),
    ],
};

/** A stand-in picture that passes the JPEG check and differs by card, so tests can tell which is which. */
const fakeJpeg = (tag: string): CardArt => ({ mime: 'image/jpeg', bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(tag)]) });
const artFor = (ids: string[], prefix = ''): Record<string, CardArt> => Object.fromEntries(ids.map((id) => [id, fakeJpeg(prefix + id)]));
const FRUIT_ART = artFor(['beet', 'cherry', 'pineapple', 'avocado', 'shh']);

/** The same shapes drawn with other cards: what a syllable set would be. */
const ALT_CARDS: CardSet = {
    id: 'alt', title: 'Other cards',
    cards: Object.fromEntries(Object.entries(FRUIT_CARDS.cards).map(([shape, c]) => [shape, { ...c, id: `alt-${c.id}`, name: `Alt ${c.name}` }])),
};
const ALT_ART = artFor(['alt-beet', 'alt-cherry', 'alt-pineapple', 'alt-avocado', 'alt-shh']);

const sha256 = (bytes: Uint8Array) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const int16s = (wav: Uint8Array): Int16Array => new Int16Array(wav.buffer.slice(wav.byteOffset + WAV_HEADER_BYTES, wav.byteOffset + wav.byteLength));
const asInt = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767) + 0;   // + 0 turns -0 into 0, as reading an Int16Array does

describe('toBase64', () => {
    it('agrees with Node for every length from 0 to 12 and for a longer run of every byte value', () => {
        for (let n = 0; n <= 12; n++) {
            const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);
            expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
        }
        const all = Uint8Array.from({ length: 1000 }, (_, i) => i & 255);
        expect(toBase64(all)).toBe(Buffer.from(all).toString('base64'));
    });
});

describe('cards', () => {
    it('finds the card for each shape of event the fruit set covers', () => {
        const names = FRUITS.events.map((e) => cardFor(FRUIT_CARDS, e).id);
        expect(names).toEqual(['beet', 'cherry', 'pineapple', 'avocado', 'shh', 'beet', 'cherry']);
    });

    it('says which event and which shape has no card', () => {
        const dotted = event('dotted', [[0, 1], [3, 4]]);
        expect(() => cardFor(FRUIT_CARDS, dotted)).toThrow(NoCardError);
        try { cardFor(FRUIT_CARDS, dotted); } catch (e) {
            expect((e as NoCardError).eventId).toBe('dotted');
            expect((e as NoCardError).shape).toBe('1:0/1,3/4');
            expect((e as Error).message).toContain('fruit-eyfs');
        }
        expect(() => cardFor(FRUIT_CARDS, event('long', [[0, 1]], 2))).toThrow(NoCardError);   // two beats: the fruit set has no card for it
    });

    it('does not count a card that is only inherited, as a plain object would hand one out for a name like "constructor"', () => {
        const beet = { id: 'beet', name: 'Beet', says: 'ta' };
        const inherited = { id: 'inherited', title: 'Inherited', cards: Object.create({ [shapeOf(event('a', even(1)))]: beet }) } as CardSet;
        expect(() => cardFor(inherited, event('a', even(1)))).toThrow(NoCardError);
        const own = { id: 'own', title: 'Own', cards: { [shapeOf(event('a', even(1)))]: beet } } as CardSet;
        expect(cardFor(own, event('a', even(1)))).toBe(beet);
    });

    it('says a card has no picture, not a TypeError, even when the card is called "constructor" or "toString"', () => {
        for (const id of ['constructor', 'toString', '__proto__', 'valueOf']) {
            const odd = { id: 'odd', title: 'Odd', cards: { [shapeOf(event('a', even(1)))]: { id, name: 'Odd', says: 'ta' } } } as CardSet;
            expect(() => compile({ definition: { ...FRUITS, events: [event('a', even(1))] }, cards: odd, art: {} }), id).toThrow(NoArtError);
        }
    });
});

describe('compile: the project', () => {
    const set = compile({ definition: FRUITS, cards: FRUIT_CARDS, art: FRUIT_ART });
    const sched = schedule(FRUITS);

    it('is something a saved file would be: it migrates cleanly and opens through the loader with nothing repaired', async () => {
        const migrated = migrate(set.project);
        expect(migrated.ok).toBe(true);
        expect(migrated.issues).toEqual([]);
        const seen: ProjectModel[] = [];
        const outcome = await loadProject({ json: set.project }, new AssetStore(), {
            prepare: async (model) => model,
            commit: (model) => { seen.push(model); },
        });
        expect(outcome.ok).toBe(true);
        expect(outcome.ok && outcome.issues).toEqual([]);
        expect(seen).toHaveLength(1);
    });

    it('makes one square tile for each different card, in the order the cards are first used, all on one page with no board', () => {
        const page = set.project.pages[0];
        expect(set.project.pages).toHaveLength(1);
        expect(page.source).toBeUndefined();
        expect(set.cards.map((c) => c.id)).toEqual(['beet', 'cherry', 'pineapple', 'avocado', 'shh']);
        expect(page.symbols).toHaveLength(5);
        page.symbols.forEach((s, i) => {
            expect(s.width).toBe(TILE_SIDE);
            expect(s.height).toBe(TILE_SIDE);
            expect(s.y).toBeGreaterThanOrEqual(0);
            expect(s.x + s.width).toBeLessThanOrEqual(page.width);
            expect(s.y + s.height).toBeLessThanOrEqual(page.height);
            if (i > 0) expect(s.x).toBeGreaterThanOrEqual(page.symbols[i - 1].x + TILE_SIDE);   // none overlap
            expect(s.customImageBase64).toMatch(/^data:image\/jpeg;base64,/);
        });
        const picture = (s: { customImageBase64: string }) => Buffer.from(s.customImageBase64.split(',')[1], 'base64').toString('latin1');
        expect(page.symbols.map(picture).map((p) => p.slice(4))).toEqual(['beet', 'cherry', 'pineapple', 'avocado', 'shh']);
    });

    it('has one step for each event, in order, each tile used where its card is wanted, with the exact timings', () => {
        const steps = set.project.globalSequence;
        expect(steps.map((s) => s.sym)).toEqual([0, 1, 2, 3, 4, 0, 1]);
        expect(steps.every((s) => s.page === 0)).toBe(true);
        set.project.timings.forEach((t, i) => {
            expect(t.st).toBe(sched.events[i].start);
            expect(t.et).toBe(sched.events[i].end);
            expect(t.dir).toBe('');
        });
        for (let i = 1; i < set.project.timings.length; i++) expect(set.project.timings[i].st).toBe(set.project.timings[i - 1].et);   // contiguous
        expect(set.project.round).toEqual({ start: -1, end: -1 });
    });

    it('opens on the Result view, with the default look, and records both tracks by their content', () => {
        expect(set.project.currentView).toBe('result-view');
        expect(set.project.mode).toBe('karaoke');
        expect(set.project.styleConfig.presentationMode).toBe('conveyor');
        expect(set.project.songTitle).toBe('Fruit test');
        expect(set.project.date).toBe(GENERATED_AT);
        expect(set.project.sourceFiles).toMatchObject({ pdfName: '', imageNames: [], audioVocalName: 'fruit-test-full.wav', audioBackingName: 'fruit-test-backing.wav' });
        const store = new Map((set.project.assets ?? []).map((a) => [a.id, a]));
        expect(set.project.audio?.full && store.get(set.project.audio.full)).toMatchObject({ kind: 'audio', bytes: set.full.length, name: 'fruit-test-full.wav' });
        expect(set.project.audio?.backing && store.get(set.project.audio.backing)).toMatchObject({ kind: 'audio', bytes: set.backing.length, name: 'fruit-test-backing.wav' });
        expect(set.project.audio?.full).not.toBe(set.project.audio?.backing);
        // By content: the id is the SHA-256 of the file's own bytes, worked out here with Node's own hash.
        expect(set.project.audio?.full).toBe(sha256(set.full));
        expect(set.project.audio?.backing).toBe(sha256(set.backing));
    });

    it('is the same bytes and the same JSON every time it is made, and a project saved and read back is the same project', () => {
        const again = compile({ definition: FRUITS, cards: FRUIT_CARDS, art: FRUIT_ART });
        expect(JSON.stringify(again.project)).toBe(JSON.stringify(set.project));
        expect(Buffer.from(again.full)).toEqual(Buffer.from(set.full));
        expect(Buffer.from(again.backing)).toEqual(Buffer.from(set.backing));
        const migrated = migrate(set.project);
        expect(migrated.ok && sameProject(serialize(migrated.model, { date: 'later' }), set.project)).toBe(true);
    });

    it('leaves what it was given alone', () => {
        const frozen = JSON.parse(JSON.stringify(FRUITS)) as RhythmDefinition;
        const deep = (o: unknown): void => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deep); } };
        deep(frozen);
        const art = Object.fromEntries(Object.entries(FRUIT_ART).map(([k, v]) => [k, { mime: v.mime, bytes: Uint8Array.from(v.bytes) }]));
        const before = Buffer.concat(Object.values(art).map((a) => Buffer.from(a.bytes)));
        expect(() => compile({ definition: frozen, cards: FRUIT_CARDS, art })).not.toThrow();
        expect(Buffer.concat(Object.values(art).map((a) => Buffer.from(a.bytes)))).toEqual(before);
    });
});

describe('compile: the two tracks', () => {
    const set = compile({ definition: FRUITS, cards: FRUIT_CARDS, art: FRUIT_ART });
    const sched = schedule(FRUITS);
    const { clicks, claps, seconds } = hitsOf(FRUITS);

    it('are the same length, one rate, a quiet tail past the last event', () => {
        expect(set.full.length).toBe(set.backing.length);
        expect(int16s(set.full).length).toBe(Math.round(seconds * SAMPLE_RATE));
        expect(set.seconds).toBe(seconds);
        expect(seconds).toBeGreaterThan(sched.endsAt);
        expect(new DataView(set.full.buffer, set.full.byteOffset).getUint32(24, true)).toBe(SAMPLE_RATE);
        // The tail is long enough for the last sound to ring out, and both tracks end in silence.
        expect(seconds - sched.endsAt).toBeGreaterThanOrEqual(clap(1).length);
        const lastFifty = Math.round(0.05 * SAMPLE_RATE);
        expect(int16s(set.full).slice(-lastFifty).every((v) => v === 0)).toBe(true);
        expect(int16s(set.backing).slice(-lastFifty).every((v) => v === 0)).toBe(true);
    });

    it('takes four different claps in turn, so a run of claps is not one sound over and over', () => {
        expect(new Set(claps.slice(0, 4).map((c) => c.voice)).size).toBe(4);
        expect(claps[4].voice).toBe(claps[0].voice);
        expect(claps[5].voice).toBe(claps[1].voice);
    });

    it('Backing is the clicks alone, and Full is the Backing plus the claps, sample for sample (lag 0)', () => {
        const backing = int16s(set.backing);
        const full = int16s(set.full);
        const clicksOnly = mixHits(clicks, seconds);
        const clapsOnly = mixHits(claps, seconds);
        let off = 0;
        for (let i = 0; i < backing.length; i++) {
            expect(backing[i]).toBe(asInt(clicksOnly[i]));
            off = Math.max(off, Math.abs(full[i] - backing[i] - asInt(clapsOnly[i])));
        }
        expect(off).toBeLessThanOrEqual(1);                       // rounding of the sum, one step at most
        expect(peakOf(clapsOnly)).toBeGreaterThan(0.1);
    });

    it('never clips: the loudest moment of the Full track stays under full scale', () => {
        expect(peakOf(mixHits([...clicks, ...claps], seconds))).toBeLessThan(0.98);
        expect(peakOf(int16s(set.full))).toBeLessThan(32767);
    });

    it('puts a click on every beat, a clap at every sound, and no sound at all in a rest', () => {
        expect(clicks.map((c) => c.at)).toEqual(sched.clicks.map((c) => c.at));
        expect(claps.map((c) => c.at)).toEqual(sched.events.flatMap((e) => e.onsets));
        expect(claps).toHaveLength(1 + 2 + 3 + 4 + 0 + 1 + 2);
        const rest = sched.events[4];
        const full = int16s(set.full), backing = int16s(set.backing);
        const diff = Array.from(full, (v, i) => v - backing[i]);
        const from = Math.round(rest.start * SAMPLE_RATE), to = Math.round(rest.end * SAMPLE_RATE);
        expect(diff.slice(from, to).every((v) => v === 0)).toBe(true);
    });

    it('has the first count-in click on the very first sample, accented', () => {
        const backing = int16s(set.backing);
        expect(backing[0]).toBe(0);                                // a click begins at 0 and rises from there
        expect(Math.abs(backing[3])).toBeGreaterThan(0);
        expect(backing.slice(0, 200).some((v) => Math.abs(v) > 3000)).toBe(true);
    });
});

describe('compile: the meaning is kept when something else changes', () => {
    const base = compile({ definition: FRUITS, cards: FRUIT_CARDS, art: FRUIT_ART });
    const ids = (p: typeof base.project) => ({ tiles: p.pages[0].symbols.map((s) => s.id), steps: p.globalSequence.map((s) => s.id), timingIds: p.timings.map((t) => t.id) });

    it('a different tempo changes the timings and the audio and nothing else: the ids, the tiles and the pictures stay', () => {
        const faster = compile({ definition: { ...FRUITS, tempo: 100 }, cards: FRUIT_CARDS, art: FRUIT_ART });
        expect(ids(faster.project)).toEqual(ids(base.project));
        expect(faster.project.pages).toEqual(base.project.pages);
        expect(faster.project.globalSequence).toEqual(base.project.globalSequence);
        expect(faster.project.timings.map((t) => t.st)).not.toEqual(base.project.timings.map((t) => t.st));
        faster.project.timings.forEach((t, i) => expect(t.st).toBeCloseTo((base.project.timings[i].st * 70) / 100, 12));
        expect(faster.project.audio).not.toEqual(base.project.audio);
        expect(Buffer.from(faster.full)).not.toEqual(Buffer.from(base.full));
    });

    it('other cards for the same rhythm change the pictures and nothing else: the ids, the timings and the audio stay', () => {
        const other = compile({ definition: FRUITS, cards: ALT_CARDS, art: ALT_ART });
        expect(ids(other.project)).toEqual(ids(base.project));
        expect(other.project.timings).toEqual(base.project.timings);
        expect(other.project.globalSequence).toEqual(base.project.globalSequence);
        expect(other.project.audio).toEqual(base.project.audio);
        expect(Buffer.from(other.full)).toEqual(Buffer.from(base.full));
        expect(other.project.pages[0].symbols.map((s) => s.customImageBase64)).not.toEqual(base.project.pages[0].symbols.map((s) => s.customImageBase64));
        expect(other.cards.map((c) => c.id)).toEqual(['alt-beet', 'alt-cherry', 'alt-pineapple', 'alt-avocado', 'alt-shh']);
    });

    it('a rhythm made again from its own JSON is the same project', () => {
        const again = compile({ definition: JSON.parse(JSON.stringify(FRUITS)), cards: FRUIT_CARDS, art: FRUIT_ART });
        expect(sameProject(again.project, base.project)).toBe(true);
    });
});

describe('compile: what it refuses', () => {
    it('a rhythm that is not valid, with the list of what is wrong', () => {
        expect(() => compile({ definition: { ...FRUITS, tempo: 1000 }, cards: FRUIT_CARDS, art: FRUIT_ART })).toThrow(RhythmError);
    });

    it('an event the card set has no card for, naming the event', () => {
        const def = { ...FRUITS, events: [...FRUITS.events, event('dotted-pair', [[0, 1], [3, 4]])] };
        expect(() => compile({ definition: def, cards: FRUIT_CARDS, art: FRUIT_ART })).toThrow(/dotted-pair/);
        expect(() => compile({ definition: def, cards: FRUIT_CARDS, art: FRUIT_ART })).toThrow(NoCardError);
    });

    it('a card with no picture, or a picture that is not what it says it is', () => {
        const { beet: _beet, ...withoutBeet } = FRUIT_ART;
        expect(() => compile({ definition: FRUITS, cards: FRUIT_CARDS, art: withoutBeet })).toThrow(NoArtError);
        const notJpeg = { ...FRUIT_ART, beet: { mime: 'image/jpeg' as const, bytes: Uint8Array.from([1, 2, 3, 4, 5]) } };
        expect(() => compile({ definition: FRUITS, cards: FRUIT_CARDS, art: notJpeg })).toThrow(/beet/);
        const png = { ...FRUIT_ART, beet: { mime: 'image/png' as const, bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]) } };
        expect(() => compile({ definition: FRUITS, cards: FRUIT_CARDS, art: png })).not.toThrow();
    });

    it('needs art only for the cards it uses', () => {
        const def: RhythmDefinition = { ...FRUITS, events: [event('a', even(1)), event('b', even(2))] };
        expect(() => compile({ definition: def, cards: FRUIT_CARDS, art: artFor(['beet', 'cherry']) })).not.toThrow();
    });
});
