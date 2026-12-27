// An arrangement made from the app's own boards (src/teach/arrangement.ts): three boards made as Rhythm's, Notation's
// and Pitch's Create make them, through the same compilers, brought together as three parts of one piece. A board is
// brought in as a copy and is not touched; each part's lane shows its own events on its own beats, not another part's;
// each part sounds exactly as its own board does, where the piece's one tempo puts it; the mix is what the parts add up
// to; and the piece comes back from text as it went.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/audio/levels';
import { mixHits, peakOf, type Hit } from '../../src/audio/synth';
import { placedOn, stateOf } from '../../src/lanes/draw';
import { findingsOf, lengthOf, parseArrangement, placedEvents, validateArrangement, type Arrangement, type Part, type Representation, type WhenShorter } from '../../src/music/arrangement';
import type { PitchDefinition } from '../../src/music/pitch';
import type { RhythmDefinition } from '../../src/music/rhythm';
import { FREE, NEW_TUNE, noteAt, write, type StaveTune } from '../../src/notation/stave-board';
import type { BoardResource } from '../../src/project/resources';
import { MIX_CEILING, PartError, asThreeLanes, digestOf, laneOf, mixOf, partOf, partProblems, soundOf, type PartItem } from '../../src/teach/arrangement';
import { boardOnStave } from '../../src/teach/board-stave';
import { hitsOf } from '../../src/teach/compile';
import { compileBoard, type BoardPage } from '../../src/teach/compile-board';
import { pitchHitsOf } from '../../src/teach/compile-pitch';
import { staveMusicOf } from '../../src/teach/compile-stave';
import { itemAt, lanesOf } from '../../src/teach/lanes';

// ---- Three boards, made as the three sections make them ----

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';
const tile = (i: number, card: string, beats?: number) => ({ x: (i % 4) * 180, y: Math.floor(i / 4) * 180, width: 150, height: 150, picture: `${PIC}${card}`, card, ...(beats ? { beats } : {}) });
const page = (cards: readonly (readonly [string, number?])[]): BoardPage => ({ width: 794, height: 1123, tiles: cards.map(([card, beats], i) => tile(i, card, beats)) });

/** Nothing of it can be changed from here on: a write to it throws. */
function frozen<T>(value: T): T {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const v of Object.values(value)) frozen(v);
    }
    return value;
}

/** A board of cards as Create makes one, and the music its project keeps. */
const boardOf = (set: string, title: string, cards: readonly (readonly [string, number?])[], over: Partial<Parameters<typeof compileBoard>[0]> = {}): BoardResource => frozen(
    compileBoard({ title, area: set === 'rhythm' || set === 'syllables' ? 'rhythm' : 'pitch', set, pages: [page(cards)], tempo: 60, instrument: 'woodblock', ...over }).project.resources![0],
);

/** A tune written box after box, as the stave's editor writes it. */
function tuneFrom(pairs: readonly (readonly [number | null, number])[], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) { t = write(t, at, step, beats); at += step === null ? 1 : beats; }
    return t;
}

/** Rhythm's Create: a board of syllable cards, ta, ta-di, ta-a, on the wood block at 100 beats a minute. */
const DRUM = boardOf('syllables', 'Drum pattern', [['ta'], ['ta-di'], ['ta-a']], { tempo: 100 });
/** Notation's Create: the release fixture. G major, 4/4: G4, A4 (two beats), F sharp 4 (two beats, over the bar line), a rest, G4 (two beats). */
const WRITTEN = tuneFrom([[2, 1], [3, 2], [1, 2], [null, 1], [2, 2]], { tonic: 55 });
const TUNE = frozen(staveMusicOf(WRITTEN, { title: 'The tune', tempo: 80, sound: 'bell' }));
/** Pitch's Create: a board of bells, do for two beats and sol for two, do on C, on the xylophone. */
const BELLS = boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 60 });

/** The three boards as they were before anything here was done with them. */
const BEFORE = JSON.stringify([DRUM, TUNE, BELLS]);

const entering = (p: Part, at: number, whenShorter: WhenShorter): Part => ({ ...p, entry: { at, whenShorter } });
const showing = (p: Part, shown: Representation): Part => ({ ...p, shown });
const hearing = (p: Part, sound: Partial<Part['sound']>): Part => ({ ...p, sound: { ...p.sound, ...sound } });
const piece = (parts: Part[], over: Partial<Arrangement> = {}): Arrangement => ({ version: 1, id: 'band-piece', title: 'Band piece', tempo: 80, countIn: 4, time: 4, beat: true, parts, ...over });

const drumPart = partOf(DRUM, { id: 'drum', name: 'Drum' });
const tunePart = partOf(TUNE, { id: 'tune', name: 'Tune' });
const bellsPart = partOf(BELLS, { id: 'bells', name: 'Bells' });
/** The drum pattern again and again, the tune once, and the bells coming in at the second bar. */
const BAND = piece([entering(drumPart, 0, 'ostinato'), tunePart, entering(bellsPart, 4, 'once')]);

/** A lane's cards as [card, at, beats, event] rows: the event its id and its pass, or null. */
const rows = (items: readonly PartItem[]) => items.map((i) => [i.card, i.at, i.beats, i.event ? `${i.event.id}#${i.event.pass}` : null]);
/** The lane of a part of an arrangement, by the part's id. */
const laneIn = (a: Arrangement, id: string) => laneOf(a, a.parts.find((p) => p.id === id)!);
const cardsOf = (a: Arrangement, id: string): readonly PartItem[] => {
    const lane = laneIn(a, id);
    if (lane.ok === false || lane.as !== 'cards') throw new Error(lane.ok === false ? lane.why : 'not cards');
    return lane.items;
};
const why = (a: Arrangement, id: string): string => {
    const lane = laneIn(a, id);
    return lane.ok === false ? lane.why : '';
};
/** How far apart two runs of samples are at their furthest. */
const apart = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
    let d = Math.abs(a.length - b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    return d;
};
const at = (hits: readonly Hit[]) => hits.map((h) => h.at);

describe('a board brought in as a part', () => {
    it('is what it was made as: a rhythm, or a tune whose tonic is said for what it is', () => {
        const hands = boardOf('handsigns', 'Hand signs', [['hand-do', 1], ['hand-mi', 1]], { tonic: 62 });
        const staves = boardOf('notation', 'Stave cards', [['staff-c4', 1], ['staff-e4', 2]]);
        const pitches = boardOf('pitches', 'Pitch cards', [['pitch-g4', 1]]);
        const fruit = boardOf('rhythm', 'Fruit', [['beet'], ['cherry'], ['shh']]);
        const was = (r: BoardResource) => { const p = partOf(r, { id: 'p' }); return [p.music.kind, p.music.bars, 'tonal' in p.music ? p.music.tonal : 'none', p.shown, p.from?.set]; };
        expect(was(DRUM)).toEqual(['rhythm', false, 'none', { as: 'cards', set: 'syllables' }, 'syllables']);
        expect(was(fruit)).toEqual(['rhythm', false, 'none', { as: 'cards', set: 'rhythm' }, 'rhythm']);
        expect(was(BELLS)).toEqual(['pitch', false, 'do', { as: 'cards', set: 'pitch' }, 'pitch']);
        expect(was(hands)).toEqual(['pitch', false, 'do', { as: 'cards', set: 'handsigns' }, 'handsigns']);
        expect(was(staves)).toEqual(['pitch', false, 'written', { as: 'cards', set: 'notation' }, 'notation']);
        expect(was(pitches)).toEqual(['pitch', false, 'written', { as: 'cards', set: 'pitches' }, 'pitches']);
        // A tune written on the stave is the one thing written in bars, in a key, and it is shown as it was written.
        expect(was(TUNE)).toEqual(['pitch', true, 'key', { as: 'stave', colours: false, names: true }, 'stave']);
    });

    it('a rhythm is given no tonic', () => {
        expect(Object.keys(drumPart.music).sort()).toEqual(['bars', 'definition', 'kind']);
        expect('tonic' in drumPart.music.definition).toBe(false);
    });

    it('is a copy of the board\'s music, whole: nothing done to the part reaches the board', () => {
        expect(drumPart.music.definition).toEqual(DRUM.definition);
        expect(tunePart.music.definition).toEqual(TUNE.definition);
        expect(bellsPart.music.definition).toEqual(BELLS.definition);
        for (const [p, board] of [[drumPart, DRUM], [tunePart, TUNE], [bellsPart, BELLS]] as const) {
            expect(p.music.definition).not.toBe(board.definition);
            expect(p.music.definition.events).not.toBe(board.definition.events);
            expect(p.music.definition.events[0]).not.toBe(board.definition.events[0]);
        }
        // Its own tempo, bars and tonic are kept as they were, though the piece is played at the piece's.
        expect([DRUM.definition.tempo, drumPart.music.definition.tempo]).toEqual([100, 100]);
        expect((bellsPart.music.definition as PitchDefinition).tonic).toBe(60);
        // The copy can be written on; the board cannot, and is not.
        const mine = partOf(TUNE, { id: 'mine' });
        (mine.music.definition.events as unknown as { beats: number }[])[0].beats = 3;
        (mine.music.definition as { tonic: number }).tonic = 60;
        expect(TUNE.definition.events[0].beats).toBe(1);
        expect((TUNE.definition as PitchDefinition).tonic).toBe(55);
        expect(JSON.stringify([DRUM, TUNE, BELLS])).toBe(BEFORE);
    });

    it('starts as it was made, on the piece\'s first beat, played once: nothing repeats until it is chosen', () => {
        for (const p of [drumPart, tunePart, bellsPart]) expect(p.entry).toEqual({ at: 0, whenShorter: 'once' });
        expect([drumPart.sound, tunePart.sound, bellsPart.sound]).toEqual([
            { voice: 'woodblock', volume: 100, muted: false, solo: false },
            { voice: 'bell', volume: 100, muted: false, solo: false },
            { voice: 'xylophone', volume: 100, muted: false, solo: false },
        ]);
        expect([drumPart.id, drumPart.name]).toEqual(['drum', 'Drum']);
        // With no name given it is called what its board was.
        expect(partOf(BELLS, { id: 'b' }).name).toBe('Two bells');
    });

    it('says where it came from: what it was, what it was called, and a digest of its music as it was then', () => {
        expect(bellsPart.from).toEqual({ set: 'pitch', title: 'Two bells', digest: digestOf(BELLS) });
        expect(digestOf(BELLS)).toMatch(/^sha256:[0-9a-f]{64}$/);
        expect(partOf(BELLS, { id: 'b', on: '2026-12-27T21:00:00.000Z' }).from).toEqual({ set: 'pitch', title: 'Two bells', digest: digestOf(BELLS), on: '2026-12-27T21:00:00.000Z' });
        expect(new Set([digestOf(DRUM), digestOf(TUNE), digestOf(BELLS)]).size).toBe(3);
    });

    it('the digest is the board\'s music and nothing else: the same however it is put together, another for any change to it', () => {
        const again = boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 60 });
        expect(digestOf(again)).toBe(digestOf(BELLS));
        const backwards = (v: unknown): unknown => (Array.isArray(v) ? v.map(backwards)
            : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, backwards(x)])) : v);
        expect(Object.keys(backwards(BELLS) as object)).not.toEqual(Object.keys(BELLS));
        expect(digestOf(backwards(BELLS) as BoardResource)).toBe(digestOf(BELLS));
        // The name it has in its project is not its music.
        expect(digestOf({ ...BELLS, id: 'another' })).toBe(digestOf(BELLS));
        const others = [
            boardOf('pitch', 'Two bells', [['do', 2], ['sol', 1]], { sound: 'xylophone', tonic: 60 }),
            boardOf('pitch', 'Two bells', [['do', 2], ['la', 2]], { sound: 'xylophone', tonic: 60 }),
            boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 62 }),
            boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'bell', tonic: 60 }),
            boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 60, tempo: 72 }),
            boardOf('pitch', 'Three bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 60 }),
            boardOf('handsigns', 'Two bells', [['hand-do', 2], ['hand-sol', 2]], { sound: 'xylophone', tonic: 60 }),
        ];
        expect(new Set([digestOf(BELLS), ...others.map(digestOf)]).size).toBe(8);
        expect(digestOf({ ...TUNE, stave: { colours: true, names: true } })).not.toBe(digestOf(TUNE));
    });

    it('is refused, in words, where what it is cannot be said', () => {
        expect(() => partOf({ ...BELLS, set: 'kazoos' }, { id: 'k' })).toThrow(PartError);
        expect(() => partOf({ ...BELLS, set: 'kazoos' }, { id: 'k' })).toThrow('made from cards this version does not know ("kazoos")');
        expect(() => partOf({ ...DRUM, sound: { beat: true } }, { id: 'd' })).toThrow('What this board is played with is not named.');
        // A rhythm made from cards this version does not know is still a rhythm: it has no tonic to be wrong about.
        expect(partOf({ ...DRUM, set: 'body-percussion' }, { id: 'd' }).music).toEqual({ kind: 'rhythm', definition: DRUM.definition, bars: false });
    });
});

describe('the band\'s piece: three boards as three parts', () => {
    it('is an arrangement, with nothing in the way of showing or playing it', () => {
        expect(validateArrangement(BAND)).toEqual([]);
        expect(partProblems(BAND)).toEqual([]);
        expect(lengthOf(BAND)).toBe(8);
    });

    it('says that its tunes are in two keys, and moves neither', () => {
        expect(findingsOf(BAND).map((f) => f.message)).toEqual([
            'The tunes of this piece are not in one key: "Tune" is in G major; "Bells" has do on C. Nothing has been moved: each sounds where its own music puts it.',
        ]);
    });

    it('the drum\'s lane is its own cards, twice through; the bells\' lane waits four beats and then is its two bells', () => {
        expect(rows(cardsOf(BAND, 'drum'))).toEqual([
            ['ta', 0, 1, 'card-1#0'], ['ta-di', 1, 1, 'card-2#0'], ['ta-a', 2, 2, 'card-3#0'],
            ['ta', 4, 1, 'card-1#1'], ['ta-di', 5, 1, 'card-2#1'], ['ta-a', 6, 2, 'card-3#1'],
        ]);
        expect(rows(cardsOf(BAND, 'bells'))).toEqual([
            ['shh', 0, 1, null], ['shh', 1, 1, null], ['shh', 2, 1, null], ['shh', 3, 1, null],
            ['do', 4, 2, 'card-1#0'], ['sol', 6, 2, 'card-2#0'],
        ]);
        expect(cardsOf(BAND, 'drum').every((i) => !i.tied)).toBe(true);
    });

    it('the tune\'s lane is the tune as it was written: its key, its time and its notes, the F sharp held over the bar line one note still', () => {
        const lane = laneOf(BAND, BAND.parts[1]);
        expect(lane).toEqual({ ok: true, as: 'stave', tune: WRITTEN });
    });

    it('each lane lights its own events, beat by beat, not another part\'s', () => {
        const drum = cardsOf(BAND, 'drum'), bells = cardsOf(BAND, 'bells');
        const lane = laneOf(BAND, BAND.parts[1]);
        const tune = lane.ok && lane.as === 'stave' ? lane.tune : null;
        const lit = Array.from({ length: 8 }, (_, b) => [
            drum[itemAt(drum, b)].card,
            noteAt(tune!, b)?.step ?? 'rest',
            bells[itemAt(bells, b)].card,
        ]);
        expect(lit).toEqual([
            ['ta', 2, 'shh'],
            ['ta-di', 3, 'shh'],
            ['ta-a', 3, 'shh'],
            ['ta-a', 1, 'shh'],
            ['ta', 1, 'do'],
            ['ta-di', 'rest', 'do'],
            ['ta-a', 2, 'sol'],
            ['ta-a', 2, 'sol'],
        ]);
        // What each lane lights is the event of its own part that is sounding on that beat, by name and by pass.
        for (const [id, items] of [['drum', drum], ['bells', bells]] as const) {
            const part = BAND.parts.find((p) => p.id === id)!;
            const placed = placedEvents(BAND, part);
            for (let b = 0; b < 8; b++) {
                const own = placed.find((e) => e.at <= b && b < e.at + e.beats);
                const shown = items[itemAt(items, b)].event;
                expect(shown, `${id}, beat ${b}`).toEqual(own ? { id: own.id, pass: own.pass } : null);
            }
        }
    });

    it('the lanes\' own drawing rings, on each beat, exactly the card of the part\'s own event', () => {
        // The rule the drawing uses (src/lanes/draw.ts): the cards a page shows, and which of them is sounding now.
        for (const id of ['drum', 'bells']) {
            const items = cardsOf(BAND, id);
            const shown = placedOn(items, 8, 8, 0);
            for (let b = 0; b < 8; b++) {
                const now = shown.filter((p) => stateOf(p, b, items) === 'now').map((p) => p.item);
                expect(now, `${id}, beat ${b}`).toEqual([items[itemAt(items, b)]]);
            }
            expect(shown.every((p) => stateOf(p, -1, items) === 'next')).toBe(true);
        }
    });

    it('is drawn by the three lanes as they stand: cards, the stave, cards, the piece\'s beats their columns', () => {
        const three = asThreeLanes(BAND);
        expect(three.ok).toBe(true);
        if (three.ok === false) return;
        expect(three.tune).toEqual(WRITTEN);
        expect(three.lanes.beats).toBe(8);
        expect(three.lanes.rhythm).toEqual(cardsOf(BAND, 'drum'));
        expect(three.lanes.bells).toEqual(cardsOf(BAND, 'bells'));
    });

    it('any other shape of piece is told why the lanes as they stand do not draw it', () => {
        const order = 'The lanes are drawn as cards, the stave and cards, one under another, so they show a piece of three parts in that order.';
        expect(asThreeLanes(piece([tunePart, entering(drumPart, 0, 'ostinato')]))).toEqual({ ok: false, why: order });
        expect(asThreeLanes(piece([tunePart, entering(drumPart, 0, 'ostinato'), bellsPart]))).toEqual({ ok: false, why: order });
        expect(asThreeLanes(piece([entering(drumPart, 0, 'ostinato'), tunePart, showing(bellsPart, { as: 'cards', set: 'syllables' })])).ok).toBe(true);
        // A lane that cannot show its part says so itself.
        expect(asThreeLanes(piece([entering(showing(drumPart, { as: 'cards', set: 'pitch' }), 0, 'ostinato'), tunePart, bellsPart]))).toEqual({
            ok: false, why: '"Drum" is a rhythm, and these cards are not rhythm cards.',
        });
    });
});

describe('what the piece sounds like', () => {
    it('the beat, and each part on its own sound where the piece\'s tempo puts it', () => {
        const { clicks, sounds, seconds } = soundOf(BAND);
        expect(at(clicks)).toEqual([0, 0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25, 6, 6.75, 7.5, 8.25]);
        expect(clicks.map((c) => c.gain)).toEqual([0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3]);
        // The drum, then the tune, then the bells: every sound of each, in order.
        expect(sounds.map((h) => [h.at, h.gain])).toEqual([
            [3, 0.5], [3.75, 0.5], [4.125, 0.5], [4.5, 0.5], [6, 0.5], [6.75, 0.5], [7.125, 0.5], [7.5, 0.5],
            [3, 0.3], [3.75, 0.3], [5.25, 0.3], [7.5, 0.3],
            [6, 0.3], [7.5, 0.3],
        ]);
        expect([LEVELS.clap, LEVELS.bellOverBeat]).toEqual([0.5, 0.3]);
        // To the end of the piece and a quiet tail after it.
        expect(seconds).toBeCloseTo(9.6, 10);
    });

    it('a note held over a bar line sounds once: the tune strikes nothing on the first beat of its second bar', () => {
        const tune = soundOf(BAND, { only: 'tune' }).sounds;
        expect(at(tune)).toEqual([3, 3.75, 5.25, 7.5]);
        expect(at(tune)).not.toContain(6);
    });

    it('the tune sounds exactly as its own board does: the same notes at the same pitches, none moved', () => {
        const own = pitchHitsOf({ ...(TUNE.definition as PitchDefinition), tempo: 80, countIn: 4 }, 'bell');
        const here = soundOf(BAND, { only: 'tune' });
        expect(here.sounds.map((h) => [h.at, h.gain])).toEqual(own.bells.map((h) => [h.at, h.gain]));
        expect(apart(mixHits(here.sounds, 9.6), mixHits(own.bells, 9.6))).toBe(0);
        // Not the same as the tune a tone lower: the check would see a note that had moved.
        const moved = pitchHitsOf({ ...(TUNE.definition as PitchDefinition), tempo: 80, countIn: 4, tonic: 53 }, 'bell');
        expect(apart(mixHits(here.sounds, 9.6), mixHits(moved.bells, 9.6))).toBeGreaterThan(0.1);
    });

    it('the bells sound as their own board does, a bar later, in their own key and on their own sound', () => {
        const own = pitchHitsOf({ ...(BELLS.definition as PitchDefinition), tempo: 80, countIn: 8 }, 'xylophone');
        const here = soundOf(BAND, { only: 'bells' });
        expect(at(here.sounds)).toEqual([6, 7.5]);
        expect(apart(mixHits(here.sounds, 9.6), mixHits(own.bells, 9.6))).toBe(0);
        expect(apart(mixHits(here.sounds, 9.6), mixHits(pitchHitsOf({ ...(BELLS.definition as PitchDefinition), tempo: 80, countIn: 8 }, 'bell').bells, 9.6))).toBeGreaterThan(0.01);
    });

    it('a held sound is held for as long as its note is: the organ sounds as its own board\'s organ does', () => {
        const held = boardOf('pitch', 'Held', [['do', 4], ['mi', 2], ['sol', 1]], { sound: 'organ', tonic: 60 });
        const a = piece([partOf(held, { id: 'held', name: 'Held' })], { time: null });
        const own = pitchHitsOf({ ...(held.definition as PitchDefinition), tempo: 80, countIn: 4 }, 'organ');
        const here = soundOf(a);
        expect(here.sounds.map((h) => [h.at, h.voice.length])).toEqual(own.bells.map((h) => [h.at, h.voice.length]));
        expect(new Set(here.sounds.map((h) => h.voice.length)).size).toBe(3);
        expect(apart(mixHits(here.sounds, here.seconds), mixHits(own.bells, here.seconds))).toBe(0);
        expect(here.seconds).toBe(own.seconds);
    });

    it('the track runs until the last note has rung out, where that is after the piece\'s quiet tail', () => {
        // One bell on the one beat of the piece: struck at 3 seconds, it rings 1.4 more, and the piece's own tail ends at 4.35.
        const one = piece([partOf(boardOf('pitch', 'One', [['do', 1]]), { id: 'one' })], { time: null });
        const { sounds, seconds } = soundOf(one);
        expect(at(sounds)).toEqual([3]);
        expect(sounds[0].voice.length).toBeCloseTo(1.4, 10);
        expect(seconds).toBeCloseTo(4.5, 10);
        expect(seconds).toBe(pitchHitsOf({ ...(one.parts[0].music.definition as PitchDefinition), tempo: 80, countIn: 4 }).seconds);
        expect(mixOf(one).samples).toHaveLength(Math.round(seconds * 44100));
    });

    it('an ostinato sounds as its board would played twice through, its instrument\'s variants taking turns as they do there', () => {
        const def = DRUM.definition as RhythmDefinition;
        const twice: RhythmDefinition = { ...def, tempo: 80, countIn: 4, events: [...def.events, ...def.events.map((e) => ({ ...e, id: `${e.id}-again` }))] };
        const claps = piece([entering(hearing(drumPart, { voice: 'clap' }), 0, 'ostinato'), tunePart]);
        const here = soundOf(claps, { only: 'drum' });
        const own = hitsOf(twice);
        expect(here.sounds.map((h) => [h.at, h.gain])).toEqual(own.claps.map((h) => [h.at, h.gain]));
        expect(apart(mixHits(here.sounds, 9.6), mixHits(own.claps, 9.6))).toBe(0);
    });

    it('a part sounds the same alone as among the others: the piece is its parts added together', () => {
        const all = mixHits(soundOf(BAND).sounds, 9.6);
        const each = ['drum', 'tune', 'bells'].map((id) => mixHits(soundOf(BAND, { only: id }).sounds, 9.6));
        const sum = all.map((_, i) => each[0][i] + each[1][i] + each[2][i]);
        expect(apart(all, sum)).toBeLessThan(1e-12);
        expect(peakOf(each[0])).toBeGreaterThan(0.1);
        expect(peakOf(each[2])).toBeGreaterThan(0.1);
        // The rest of the band, for the group that plays the bells: the drum and the tune, and no bell.
        const rest = mixHits(soundOf(BAND, { without: 'bells' }).sounds, 9.6);
        expect(apart(rest, each[0].map((v, i) => v + each[1][i]))).toBeLessThan(1e-12);
    });

    it('a part\'s level is its own: half as loud is half the level, muted is no sound of it, solo is it alone', () => {
        const with_ = (id: string, sound: Partial<Part['sound']>) => ({ ...BAND, parts: BAND.parts.map((p) => (p.id === id ? hearing(p, sound) : p)) });
        expect(soundOf(with_('drum', { volume: 50 })).sounds.slice(0, 8).map((h) => h.gain)).toEqual(Array(8).fill(0.25));
        expect(soundOf(with_('drum', { volume: 50 })).sounds.slice(8).map((h) => h.gain)).toEqual(Array(6).fill(0.3));
        expect(soundOf(with_('tune', { volume: 50 })).sounds.map((h) => h.gain)).toEqual([...Array(8).fill(0.5), ...Array(4).fill(0.15), 0.3, 0.3]);
        expect(at(soundOf(with_('drum', { muted: true })).sounds)).toEqual([3, 3.75, 5.25, 7.5, 6, 7.5]);
        expect(at(soundOf(with_('bells', { solo: true })).sounds)).toEqual([6, 7.5]);
        expect(at(soundOf(with_('bells', { volume: 0 })).sounds)).toHaveLength(12);
        // The beat goes on under whatever is heard, and is left out where the piece has it off.
        expect(soundOf(BAND, { only: 'bells' }).clicks).toHaveLength(12);
        expect(soundOf({ ...BAND, beat: false }).clicks).toEqual([]);
    });

    it('the mix is the sounds added, untouched where they stay under the ceiling', () => {
        const { clicks, sounds, seconds } = soundOf(BAND);
        const mix = mixOf(BAND);
        expect(mix.master).toBe(1);
        expect(mix.seconds).toBe(seconds);
        expect(apart(mix.samples, mixHits([...clicks, ...sounds], seconds))).toBe(0);
        expect(peakOf(mix.samples)).toBeLessThanOrEqual(MIX_CEILING);
    });

    it('where the parts together would pass the ceiling, the whole mix comes down by one number, and the parts keep their balance', () => {
        const organ = (id: string) => entering(partOf(boardOf('pitch', id, [['do', 4]], { sound: 'organ', tonic: 60 }), { id }), 0, 'once');
        const loud = piece(['one', 'two', 'three', 'four', 'five', 'six'].map(organ), { time: null });
        const raw = soundOf(loud);
        const unmixed = mixHits([...raw.clicks, ...raw.sounds], raw.seconds);
        expect(peakOf(unmixed)).toBeGreaterThan(1);
        const mix = mixOf(loud);
        expect(mix.master).toBeLessThan(1);
        expect(mix.master).toBeCloseTo(MIX_CEILING / peakOf(unmixed), 12);
        expect(peakOf(mix.samples)).toBeCloseTo(MIX_CEILING, 12);
        expect(apart(mix.samples, unmixed.map((v) => v * mix.master))).toBe(0);
    });

    it('a sound this version has not got is said by the part\'s name, and never reaches the mix', () => {
        const odd = piece([hearing(drumPart, { voice: 'kazoo' }), tunePart]);
        expect(() => soundOf(odd)).toThrow('There is no instrument called "kazoo" to play "Drum".');
        expect(() => soundOf(piece([drumPart, hearing(tunePart, { voice: 'kazoo' })]))).toThrow('There is no sound called "kazoo" to play "Tune".');
        expect(partProblems(odd)).toEqual([{ part: 'drum', message: 'There is no instrument called "kazoo" to play "Drum".' }]);
        // A part that is not heard is not asked for its sound.
        expect(() => soundOf(odd, { only: 'tune' })).not.toThrow();
    });
});

describe('a part is not its lane: the same music shown another way', () => {
    it('a tune\'s rhythm as syllables is what the lanes of that tune say: a held note the longest cards that fit, tied over the bar line', () => {
        const said = cardsOf(piece([showing(tunePart, { as: 'cards', set: 'syllables' })]), 'tune');
        expect(said.map(({ event: _event, ...item }) => item)).toEqual(lanesOf(WRITTEN).rhythm);
        expect(rows(said)).toEqual([
            ['ta', 0, 1, 'note-1#0'], ['ta-a', 1, 2, 'note-2#0'], ['ta', 3, 1, 'note-3#0'], ['ta', 4, 1, 'note-3#0'], ['shh', 5, 1, 'note-4#0'], ['ta-a', 6, 2, 'note-5#0'],
        ]);
        expect(said.map((i) => i.tied)).toEqual([false, false, false, true, false, false]);
    });

    it('a tune\'s bells are its scale points in its own key, as the lanes of that tune show them: in G it is G that is do', () => {
        const rung = cardsOf(piece([showing(tunePart, { as: 'cards', set: 'pitch' })]), 'tune');
        expect(rung.map(({ event: _event, ...item }) => item)).toEqual(lanesOf(WRITTEN).bells);
        expect(rows(rung).map((r) => r[0])).toEqual(['do', 're', 'ti', 'shh', 'do']);
        expect(rows(cardsOf(piece([showing(tunePart, { as: 'cards', set: 'handsigns' })]), 'tune')).map((r) => r[0])).toEqual(['hand-do', 'hand-re', 'hand-ti', 'shh', 'hand-do']);
    });

    it('a board of bells on the stave is the stave\'s own reading of that board: no bars made up in a piece with none, the piece\'s bars in a piece with them', () => {
        const free = laneIn(piece([showing(bellsPart, { as: 'stave', colours: true, names: true })], { time: null }), 'bells');
        const read = boardOnStave(BELLS.definition as PitchDefinition, { keyed: true, colours: true });
        expect(read.ok).toBe(true);
        expect(free).toEqual({ ok: true, as: 'stave', tune: read.ok ? read.tune : null });
        expect(free.ok && free.as === 'stave' ? free.tune.time : '').toBe(FREE);
        // How it is shown is the part's to say: with no colours and no pitches under the notes, it is the same reading without them.
        const plain = laneIn(piece([showing(bellsPart, { as: 'stave', colours: false, names: false })], { time: null }), 'bells');
        expect(plain).toEqual({ ok: true, as: 'stave', tune: read.ok ? { ...read.tune, colours: false, names: false } : null });
        const barred = laneIn(piece([showing(bellsPart, { as: 'stave', colours: false, names: false }), tunePart]), 'bells');
        expect(barred).toEqual({ ok: true, as: 'stave', tune: { time: 4, tonic: 60, colours: false, names: false, notes: [{ at: 0, beats: 2, step: -2 }, { at: 2, beats: 2, step: 2 }] } });
    });

    it('bells and hand signs are the same notes; written pitches have their own cards, and no bells', () => {
        expect(rows(cardsOf(piece([showing(bellsPart, { as: 'cards', set: 'handsigns' })], { time: null }), 'bells')).map((r) => r[0])).toEqual(['hand-do', 'hand-sol']);
        const notes = partOf(boardOf('pitches', 'Notes', [['pitch-c4', 1], ['pitch-g4', 2]]), { id: 'notes', name: 'Notes' });
        const a = (shown: Representation) => piece([showing(notes, shown)], { time: null });
        expect(rows(cardsOf(a({ as: 'cards', set: 'pitches' }), 'notes'))).toEqual([['pitch-c4', 0, 1, 'card-1#0'], ['pitch-g4', 1, 2, 'card-2#0']]);
        expect(rows(cardsOf(a({ as: 'cards', set: 'notation' }), 'notes')).map((r) => r[0])).toEqual(['staff-c4', 'staff-g4']);
        expect(why(a({ as: 'cards', set: 'pitch' }), 'notes')).toBe('"Notes" is written pitches, which have no do, so it has no bells.');
        expect(why(a({ as: 'cards', set: 'handsigns' }), 'notes')).toBe('"Notes" is written pitches, which have no do, so it has no hand signs.');
    });

    it('a rhythm is shown with either set of rhythm cards that has a card for each of its sounds, and a rest is a Shh on each of its beats', () => {
        const fruit = partOf(boardOf('rhythm', 'Fruit', [['beet'], ['cherry'], ['shh'], ['avocado']]), { id: 'fruit', name: 'Fruit' });
        const a = (p: Part, set: string) => piece([showing(p, { as: 'cards', set })], { time: null });
        expect(rows(cardsOf(a(fruit, 'rhythm'), 'fruit')).map((r) => r[0])).toEqual(['beet', 'cherry', 'shh', 'avocado']);
        expect(rows(cardsOf(a(fruit, 'syllables'), 'fruit'))).toEqual([['ta', 0, 1, 'card-1#0'], ['ta-di', 1, 1, 'card-2#0'], ['shh', 2, 1, 'card-3#0'], ['ta-ka-di-mi', 3, 1, 'card-4#0']]);
        // The syllables have a card held for two beats; the fruit have none. Pineapple's three sounds have no syllable card.
        expect(why(a(drumPart, 'rhythm'), 'drum')).toBe('"Drum" has a rhythm these cards have no card for (2 beats with one sound).');
        const threes = partOf(boardOf('rhythm', 'Threes', [['pineapple']]), { id: 'threes', name: 'Threes' });
        expect(why(a(threes, 'syllables'), 'threes')).toBe('"Threes" has a rhythm these cards have no card for (a beat with 3 sounds).');
    });

    it('a rest of several beats is a Shh on each of them, all the one event', () => {
        const music: Part['music'] = {
            kind: 'pitch', bars: false, tonal: 'do',
            definition: { version: 1, id: 'my-board', title: 'Gapped', tempo: 60, beatsPerBar: 4, countIn: 4, tonic: 60, events: [
                { id: 'a', degree: 1, octave: 0, beats: 1 }, { id: 'gap', degree: null, octave: 0, beats: 3 }, { id: 'b', degree: 5, octave: 0, beats: 1 },
            ] },
        };
        const gapped: Part = { ...bellsPart, id: 'gapped', name: 'Gapped', music, from: null };
        const a = piece([gapped], { time: null });
        expect(validateArrangement(a)).toEqual([]);
        expect(rows(cardsOf(a, 'gapped'))).toEqual([['do', 0, 1, 'a#0'], ['shh', 1, 1, 'gap#0'], ['shh', 2, 1, 'gap#0'], ['shh', 3, 1, 'gap#0'], ['sol', 4, 1, 'b#0']]);
        expect(rows(cardsOf(piece([showing(gapped, { as: 'cards', set: 'syllables' })], { time: null }), 'gapped')).map((r) => r[0])).toEqual(['ta', 'shh', 'shh', 'shh', 'ta']);
    });

    it('cards that are not for the music say so, and it is told as something in the way', () => {
        expect(why(piece([showing(drumPart, { as: 'cards', set: 'pitch' }), tunePart]), 'drum')).toBe('"Drum" is a rhythm, and these cards are not rhythm cards.');
        expect(why(piece([showing(tunePart, { as: 'cards', set: 'rhythm' })]), 'tune')).toBe('"Tune" is a tune, and these cards are not for a tune.');
        // F sharp has no written-pitch card: they are the pitches with no sharps or flats.
        expect(why(piece([showing(tunePart, { as: 'cards', set: 'pitches' })]), 'tune')).toBe('A note of "Tune" has no card among these: they are the pitches from middle C up to the C above, with no sharps or flats.');
        expect(partProblems(piece([showing(tunePart, { as: 'cards', set: 'rhythm' })]))).toEqual([{ part: 'tune', message: '"Tune" is a tune, and these cards are not for a tune.' }]);
        // A board of bells with do on E flat: the stave here does not write that key, and says which it does.
        const flat = partOf(boardOf('pitch', 'Flat', [['do', 1]], { tonic: 63 }), { id: 'flat', name: 'Flat' });
        expect(why(piece([showing(flat, { as: 'stave', colours: false, names: true })], { time: null }), 'flat')).toMatch(/^"Flat" cannot be shown on the stave\. Do is on E flat, a key of three flats\./);
    });
});

describe('a part shorter than the piece, in its lane', () => {
    const under = (whenShorter: WhenShorter, at = 0, shown?: Representation) => {
        const p = entering(shown ? showing(bellsPart, shown) : bellsPart, at, whenShorter);
        return { a: piece([tunePart, p]), p };
    };

    it('played once, it shows nothing after it has finished', () => {
        expect(rows(cardsOf(under('once').a, 'bells'))).toEqual([['do', 0, 2, 'card-1#0'], ['sol', 2, 2, 'card-2#0']]);
    });

    it('resting to the end, it shows a rest on each beat that is left, and they are no events of its music', () => {
        expect(rows(cardsOf(under('silent').a, 'bells'))).toEqual([
            ['do', 0, 2, 'card-1#0'], ['sol', 2, 2, 'card-2#0'], ['shh', 4, 1, null], ['shh', 5, 1, null], ['shh', 6, 1, null], ['shh', 7, 1, null],
        ]);
        expect(at(soundOf(under('silent').a, { only: 'bells' }).sounds)).toEqual([3, 4.5]);
        expect(at(soundOf(under('once').a, { only: 'bells' }).sounds)).toEqual([3, 4.5]);
    });

    it('as an ostinato, it starts again and stops where the piece does', () => {
        expect(rows(cardsOf(under('ostinato', 2).a, 'bells'))).toEqual([
            ['shh', 0, 1, null], ['shh', 1, 1, null], ['do', 2, 2, 'card-1#0'], ['sol', 4, 2, 'card-2#0'], ['do', 6, 2, 'card-1#1'],
        ]);
        expect(at(soundOf(under('ostinato', 2).a, { only: 'bells' }).sounds)).toEqual([4.5, 6, 7.5]);
        // One beat later the last do has a beat left: it is cut to it in the lane, and rings for that beat.
        expect(rows(cardsOf(under('ostinato', 3).a, 'bells')).slice(-1)).toEqual([['do', 7, 1, 'card-1#1']]);
    });

    it('on the stave it is the same: once ends where it ends, resting is written to the end, an ostinato is written again', () => {
        const stave: Representation = { as: 'stave', colours: false, names: true };
        const notes = (whenShorter: WhenShorter, at = 0) => {
            const { a, p } = under(whenShorter, at, stave);
            const lane = laneOf(a, p);
            return lane.ok && lane.as === 'stave' ? lane.tune.notes.map((n) => [n.at, n.beats, n.step]) : [];
        };
        expect(notes('once')).toEqual([[0, 2, -2], [2, 2, 2]]);
        expect(notes('silent')).toEqual([[0, 2, -2], [2, 2, 2], [4, 1, null], [5, 1, null], [6, 1, null], [7, 1, null]]);
        expect(notes('ostinato')).toEqual([[0, 2, -2], [2, 2, 2], [4, 2, -2], [6, 2, 2]]);
        expect(notes('ostinato', 3)).toEqual([[3, 2, -2], [5, 2, 2], [7, 1, -2]]);
        // The tune itself, an ostinato under a longer part, is written again bar for bar: its ties are its own.
        const long = partOf(boardOf('pitch', 'Long', [['do', 4], ['re', 4], ['mi', 4], ['do', 4]]), { id: 'long' });
        const again = laneOf(piece([long, entering(tunePart, 0, 'ostinato')]), entering(tunePart, 0, 'ostinato'));
        expect(again.ok && again.as === 'stave' ? again.tune.notes : []).toEqual([...WRITTEN.notes, ...WRITTEN.notes.map((n) => ({ ...n, at: n.at + 8 }))]);
    });
});

describe('the piece kept as text', () => {
    it('comes back as it went: the same parts, the same lanes, the same sound to the last sample', () => {
        const text = JSON.stringify(BAND);
        const back = parseArrangement(JSON.parse(text));
        expect(back).toEqual(BAND);
        expect(JSON.stringify(back)).toBe(text);
        for (const p of back.parts) expect(laneOf(back, p)).toEqual(laneOf(BAND, BAND.parts.find((q) => q.id === p.id)!));
        expect(apart(mixOf(back).samples, mixOf(BAND).samples)).toBe(0);
        expect(back.parts.map((p) => p.from?.digest)).toEqual([digestOf(DRUM), digestOf(TUNE), digestOf(BELLS)]);
    });

    it('and the three boards are as they were before any of this', () => {
        expect(JSON.stringify([DRUM, TUNE, BELLS])).toBe(BEFORE);
        expect(BAND.parts.map((p) => p.from?.digest)).toEqual([digestOf(DRUM), digestOf(TUNE), digestOf(BELLS)]);
    });
});
