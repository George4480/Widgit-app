// An arrangement made from the app's own boards (src/teach/arrangement.ts): three boards made as Rhythm's, Notation's
// and Pitch's Create make them, through the same compilers, brought together as three parts of one piece. A board is
// brought in as a copy and is not touched; each part's lane shows its own events on its own beats, not another part's;
// each part sounds exactly as its own board does, where the piece's one tempo puts it; the mix is what the parts add up
// to; and the piece comes back from text as it went.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/audio/levels';
import { addHits, mixHits, peakOf, samplesOf, type Hit, type Voice } from '../../src/audio/synth';
import { placedOn, stateOf } from '../../src/lanes/draw';
import { findingsOf, lengthOf, parseArrangement, placedEvents, placementOf, validateArrangement, versionOf, type Arrangement, type Part, type PartMusic, type Representation, type WhenShorter } from '../../src/music/arrangement';
import type { PitchDefinition } from '../../src/music/pitch';
import type { RhythmDefinition } from '../../src/music/rhythm';
import { FREE, NEW_TUNE, barEndOf, noteAt, restsOf, write, type StaveTune } from '../../src/notation/stave-board';
import type { BoardResource } from '../../src/project/resources';
import { MIX_CEILING, PartError, asThreeLanes, digestOf, laneOf, mixOf, mixerOf, partOf, partProblems, roomFor, soundOf, type PartItem } from '../../src/teach/arrangement';
import { boardOnStave } from '../../src/teach/board-stave';
import { hitsOf } from '../../src/teach/compile';
import { compileBoard, type BoardPage } from '../../src/teach/compile-board';
import { pitchHitsOf } from '../../src/teach/compile-pitch';
import { staveMusicOf } from '../../src/teach/compile-stave';
import { lanesOf } from '../../src/teach/lanes';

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
/** Pitch's Create: a board of bells, do for two beats and sol for two, in the key of C, on the xylophone. */
const BELLS = boardOf('pitch', 'Two bells', [['do', 2], ['sol', 2]], { sound: 'xylophone', tonic: 60 });

/** The three boards as they were before anything here was done with them. */
const BEFORE = JSON.stringify([DRUM, TUNE, BELLS]);

const entering = (p: Part, at: number, whenShorter: WhenShorter): Part => ({ ...p, entry: { at, whenShorter } });
const showing = (p: Part, shown: Representation): Part => ({ ...p, shown });
const hearing = (p: Part, sound: Partial<Part['sound']>): Part => ({ ...p, sound: { ...p.sound, ...sound } });
const piece = (parts: Part[], over: Partial<Arrangement> = {}): Arrangement => ({ version: versionOf({ parts }), id: 'band-piece', title: 'Band piece', tempo: 80, countIn: 4, time: 4, beat: true, parts, ...over });

const CARDS: Representation = { as: 'cards', set: 'syllables' };
/** The drum's rhythm as it is brought in, on one line; and in its board's own cards, as it is in the pieces below but where the line is what is tested. */
const linePart = partOf(DRUM, { id: 'drum', name: 'Drum' });
const drumPart = showing(linePart, CARDS);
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
        // A rhythm of syllables is written on one line; one of fruit keeps its characters.
        expect(was(DRUM)).toEqual(['rhythm', false, 'none', { as: 'line' }, 'syllables']);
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
            'Two keys: "Tune" is in G major; "Bells" is in C.',
        ]);
    });

    it('the drum\'s lane is its own cards, twice through; the bells\' lane is its two bells from the beat they come in on, with no rest made up for the wait', () => {
        expect(rows(cardsOf(BAND, 'drum'))).toEqual([
            ['ta', 0, 1, 'card-1#0'], ['ta-di', 1, 1, 'card-2#0'], ['ta-a', 2, 2, 'card-3#0'],
            ['ta', 4, 1, 'card-1#1'], ['ta-di', 5, 1, 'card-2#1'], ['ta-a', 6, 2, 'card-3#1'],
        ]);
        expect(rows(cardsOf(BAND, 'bells'))).toEqual([['do', 4, 2, 'card-1#0'], ['sol', 6, 2, 'card-2#0']]);
        expect(cardsOf(BAND, 'drum').every((i) => !i.tied)).toBe(true);
        // Where each part lies in the piece is the arrangement's to say, and no part's music holds it.
        expect(BAND.parts.map((p) => placementOf(BAND, p))).toEqual([
            { from: 0, to: 8, repeats: [4] },
            { from: 0, to: 8, repeats: [] },
            { from: 4, to: 8, repeats: [] },
        ]);
    });

    it('the tune\'s lane is the tune as it was written: its key, its time and its notes, the F sharp held over the bar line one note still', () => {
        const lane = laneOf(BAND, BAND.parts[1]);
        expect(lane).toEqual({ ok: true, as: 'stave', tune: WRITTEN });
    });

    it('each lane lights its own events, beat by beat, not another part\'s', () => {
        const drum = cardsOf(BAND, 'drum'), bells = cardsOf(BAND, 'bells');
        const lane = laneOf(BAND, BAND.parts[1]);
        const tune = lane.ok && lane.as === 'stave' ? lane.tune : null;
        const cardOn = (items: readonly PartItem[], b: number) => items.find((i) => i.at <= b && b < i.at + i.beats)?.card ?? 'waiting';
        const lit = Array.from({ length: 8 }, (_, b) => [
            cardOn(drum, b),
            noteAt(tune!, b)?.step ?? 'rest',
            cardOn(bells, b),
        ]);
        expect(lit).toEqual([
            ['ta', 2, 'waiting'],
            ['ta-di', 3, 'waiting'],
            ['ta-a', 3, 'waiting'],
            ['ta-a', 1, 'waiting'],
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
                const shown = items.find((i) => i.at <= b && b < i.at + i.beats);
                expect(shown?.event ?? null, `${id}, beat ${b}`).toEqual(own ? { id: own.id, pass: own.pass } : null);
                // Before a part comes in its lane has no card at all: waiting is not a rest.
                if (!own) expect(shown, `${id}, beat ${b}`).toBeUndefined();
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
                expect(now, `${id}, beat ${b}`).toEqual(items.filter((i) => i.at <= b && b < i.at + i.beats));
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
        const order = 'The lanes are drawn as cards that are tied when held, the stave, and cards that each say their length, one under another, so they show a piece of three parts in that order.';
        expect(asThreeLanes(piece([tunePart, entering(drumPart, 0, 'ostinato')]))).toEqual({ ok: false, why: order });
        expect(asThreeLanes(piece([tunePart, entering(drumPart, 0, 'ostinato'), bellsPart]))).toEqual({ ok: false, why: order });
        // That drawing ties the top lane's cards and marks the bottom lane's with their lengths: syllables at the bottom
        // would be given lengths they do not have, and bells at the top none of theirs.
        expect(asThreeLanes(piece([entering(drumPart, 0, 'ostinato'), tunePart, showing(bellsPart, { as: 'cards', set: 'syllables' })]))).toEqual({ ok: false, why: order });
        expect(asThreeLanes(piece([bellsPart, tunePart, showing(bellsPart, { as: 'cards', set: 'handsigns' })].map((p, i) => ({ ...p, id: `p${i}` }))))).toEqual({ ok: false, why: order });
        expect(asThreeLanes(piece([showing(tunePart, { as: 'cards', set: 'syllables' }), tunePart, showing(bellsPart, { as: 'cards', set: 'handsigns' })].map((p, i) => ({ ...p, id: `p${i}` })))).ok).toBe(true);
        // A lane that cannot show its part says so itself.
        expect(asThreeLanes(piece([entering(showing(drumPart, { as: 'cards', set: 'pitch' }), 0, 'ostinato'), tunePart, bellsPart]))).toEqual({
            ok: false, why: '"Drum" is a rhythm, and these cards are not rhythm cards.',
        });
    });
});

describe('a rhythm on one line', () => {
    const lineIn = (a: Arrangement, id: string) => {
        const lane = laneIn(a, id);
        if (lane.ok === false || lane.as !== 'line') throw new Error(lane.ok === false ? lane.why : 'not a line');
        return lane.rhythm;
    };
    const short = (a: Arrangement, id: string) => lineIn(a, id).notes.map((n) => [n.at, n.beats, n.step === null ? 'rest' : n.broken ? n.broken.notes.map((m) => m.lasts).join('+') : 'note']);
    const onLine = (id: string, set: string, cards: readonly string[]) => showing(partOf(boardOf(set, id, cards.map((c) => [c] as const)), { id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}` }), { as: 'line' });

    it('a board of syllables is brought in on one line, and it is the same part in everything but how it is shown', () => {
        expect(linePart.shown).toEqual({ as: 'line' });
        const a = piece([entering(linePart, 0, 'ostinato'), tunePart, entering(bellsPart, 4, 'once')]);
        expect(validateArrangement(a)).toEqual([]);
        expect(partProblems(a)).toEqual([]);
        expect(a.version).toBe(2);
        expect(short(a, 'drum')).toEqual([[0, 1, 'note'], [1, 1, '2+2'], [2, 2, 'note'], [4, 1, 'note'], [5, 1, '2+2'], [6, 2, 'note']]);
        expect(lineIn(a, 'drum').time).toBe(4);
        // Heard as it is in its cards, and moved, repeated and counted as they are.
        expect(soundOf(a).sounds.map((h) => [h.at, h.gain])).toEqual(soundOf(BAND).sounds.map((h) => [h.at, h.gain]));
        expect(a.parts.map((p) => placementOf(a, p))).toEqual(BAND.parts.map((p) => placementOf(BAND, p)));
        // And it comes back from text as it went.
        expect(parseArrangement(JSON.parse(JSON.stringify(a)))).toEqual(a);
    });

    it('every card of Rhythm\'s can be written: each sound where it falls in its beat, a silence as a rest', () => {
        const all = piece([onLine('syllables', 'syllables', ['ta', 'ta-di', 'ta-ka-di-mi', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-a', 'ta-a-a-a', 'ta-di'])], { time: null });
        expect(short(all, 'syllables')).toEqual([
            [0, 1, 'note'], [1, 1, '2+2'], [2, 1, '1+1+1+1'], [3, 1, '1+1+2'], [4, 1, '2+1+1'], [5, 1, '3+1'], [6, 2, 'note'], [8, 4, 'note'], [12, 1, '2+2'],
        ]);
        expect(lineIn(all, 'syllables').time).toBe(FREE);
        const fruit = piece([onLine('fruit', 'rhythm', ['beet', 'cherry', 'pineapple', 'avocado', 'shh'])], { time: null });
        expect(short(fruit, 'fruit')).toEqual([[0, 1, 'note'], [1, 1, '2+2'], [2, 1, '1+1+1'], [3, 1, '1+1+1+1'], [4, 1, 'rest']]);
        expect(lineIn(fruit, 'fruit').notes[2].broken).toEqual({ of: 3, notes: [{ at: 0, lasts: 1 }, { at: 1, lasts: 1 }, { at: 2, lasts: 1 }] });
    });

    it('nothing is written for its wait nor after it has finished; resting to the end is written, and a held sound is cut where the piece ends', () => {
        const long = partOf(boardOf('pitch', 'Long', [['do', 4], ['re', 4]]), { id: 'long' });
        expect(short(piece([long, entering(linePart, 2, 'once')]), 'drum')).toEqual([[2, 1, 'note'], [3, 1, '2+2'], [4, 2, 'note']]);
        expect(short(piece([long, entering(linePart, 2, 'silent')]), 'drum')).toEqual([[2, 1, 'note'], [3, 1, '2+2'], [4, 2, 'note'], [6, 1, 'rest'], [7, 1, 'rest']]);
        expect(short(piece([long, entering(linePart, 1, 'ostinato')]), 'drum').slice(-1)).toEqual([[7, 1, 'note']]);
    });

    it('a rhythm the line cannot write is brought in in its cards, and says why it is not on a line', () => {
        const odd = (onsets: [number, number][]): BoardResource => ({ ...DRUM, definition: { ...DRUM.definition, events: [{ id: 'card-1', beats: 1, onsets }] } } as BoardResource);
        for (const onsets of [[[1, 2]], [[0, 1], [1, 5]], [[0, 1], [1, 3]], [[0, 1], [3, 8]]] as [number, number][][]) {
            const p = partOf(odd(onsets), { id: 'odd', name: 'Odd' });
            expect(p.shown, JSON.stringify(onsets)).toEqual(CARDS);
            expect(why(piece([showing(p, { as: 'line' })], { time: null }), 'odd')).toBe('"Odd" has a beat that cannot be written on a line here: its sounds are not on the quarters or the thirds of the beat.');
        }
        expect(why(piece([showing(bellsPart, { as: 'line' })]), 'bells')).toBe('"Bells" is a tune: a line has no places for its pitches.');
        expect(why(piece([linePart], { time: 5 }), 'drum')).toBe('A line is written here in 2, 3 or 4 beats in a bar, and this piece has 5.');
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
        // The beat goes on under whatever is heard. Where the piece has it off the count-in is still heard, since it is
        // what brings everyone in: its clicks and no other. A piece with neither has no click at all.
        expect(soundOf(BAND, { only: 'bells' }).clicks).toHaveLength(12);
        expect(soundOf({ ...BAND, beat: false }).clicks).toEqual(soundOf(BAND).clicks.slice(0, BAND.countIn));
        expect(BAND.countIn).toBe(4);
        expect(at(soundOf({ ...BAND, beat: false }).clicks)).toEqual([0, 0.75, 1.5, 2.25]);
        expect(soundOf({ ...BAND, beat: false, countIn: 0 }).clicks).toEqual([]);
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
        expect(partProblems(odd)).toEqual([{ part: 'drum', of: 'sound', message: 'There is no instrument called "kazoo" to play "Drum".' }]);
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
        expect(partProblems(piece([showing(tunePart, { as: 'cards', set: 'rhythm' })]))).toEqual([{ part: 'tune', of: 'lane', message: '"Tune" is a tune, and these cards are not for a tune.' }]);
        // A board of bells in the key of E flat: the stave here does not write that key, and says which it does.
        const flat = partOf(boardOf('pitch', 'Flat', [['do', 1]], { tonic: 63 }), { id: 'flat', name: 'Flat' });
        expect(why(piece([showing(flat, { as: 'stave', colours: false, names: true })], { time: null }), 'flat')).toMatch(/^"Flat" cannot be shown on the stave\. The key is E flat, which has three flats\./);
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
        expect(rows(cardsOf(under('ostinato', 2).a, 'bells'))).toEqual([['do', 2, 2, 'card-1#0'], ['sol', 4, 2, 'card-2#0'], ['do', 6, 2, 'card-1#1']]);
        expect(placementOf(under('ostinato', 2).a, under('ostinato', 2).p)).toEqual({ from: 2, to: 8, repeats: [6] });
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

// ---- What an independent reading of the above found (27 December 2026), each as what should hold ----

/** A part's music written out, for what no board the app makes holds. */
const tuneMusic = (tonic: number, beatsPerBar: number, events: [number | null, number, number][], over: Partial<Extract<PartMusic, { kind: 'pitch' }>> = {}): PartMusic => ({
    kind: 'pitch', bars: false, tonal: 'do', ...over,
    definition: { version: 1, id: 'my-board', title: 'A tune', tempo: 60, beatsPerBar, countIn: 4, tonic, events: events.map(([degree, octave, beats], i) => ({ id: `note-${i + 1}`, degree, octave, beats })) },
});
const made = (id: string, music: PartMusic, shown: Representation): Part => ({ ...bellsPart, id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}`, music, from: null, shown });
const STAVE: Representation = { as: 'stave', colours: false, names: true };
const staveNotes = (a: Arrangement, id: string) => {
    const lane = laneIn(a, id);
    if (lane.ok === false || lane.as !== 'stave') throw new Error(lane.ok === false ? lane.why : 'not the stave');
    return lane.tune;
};

describe('a board brought in: what the reading found', () => {
    it('with a title longer than a part\'s name holds, is called as much of it as fits, and is a part a piece can hold', () => {
        const title = 'A long title for a board '.repeat(4).trim();
        expect(title).toHaveLength(99);
        const long = partOf(boardOf('pitch', title, [['do', 2]], { tonic: 60 }), { id: 'bells' });
        expect(long.name).toBe(title.slice(0, 60).trim());
        expect(long.name.length).toBeLessThanOrEqual(60);
        expect(long.from?.title).toBe(title);
        expect(validateArrangement(piece([long], { time: null }))).toEqual([]);
    });

    it('is a part a piece can hold, or says why not: nothing of a board found in a file is taken on trust', () => {
        expect(() => partOf(BELLS, { id: 'Bells 1' })).toThrow(PartError);
        expect(() => partOf(BELLS, { id: 'Bells 1' })).toThrow('This board cannot be a part of a piece as it is: id must be lower-case words joined by hyphens, up to 64 characters.');
        expect(() => partOf(BELLS, { id: 'b', name: 'x'.repeat(61) })).toThrow('name must be some words, up to 60 characters.');
        expect(() => partOf(BELLS, { id: 'b', on: 'yesterday' })).toThrow('from.on must be a date and time');
        // A tune written in bars that stops part of the way through one: the stave never saves that, and a file may hold it.
        const cut = { ...TUNE, definition: { ...TUNE.definition, events: TUNE.definition.events.slice(0, -1) } } as BoardResource;
        expect(() => partOf(cut, { id: 't' })).toThrow('last 6 beats, which is not a whole number of bars of 4');
        const odd = { ...BELLS, definition: { ...BELLS.definition, events: [{ id: 'card-1', degree: 9, octave: 0, beats: 1 }] } } as BoardResource;
        expect(() => partOf(odd, { id: 'o' })).toThrow('music.definition.events[0].degree must be a whole number from 1 (do) to 7 (ti), or null for a rest.');
    });

    it('keeps the name of the file it came from, which is what tells two boards Create gave one title apart for a person', () => {
        const one = boardOf('pitch', 'My Pitch board', [['do', 2], ['sol', 2]], { tonic: 60 });
        const two = boardOf('pitch', 'My Pitch board', [['mi', 2], ['sol', 2]], { tonic: 62 });
        const a = partOf(one, { id: 'one', file: 'Year 3 bells.json' });
        const b = partOf(two, { id: 'two', file: 'Year 4 bells.seesong' });
        expect([a.from?.title, b.from?.title]).toEqual(['My Pitch board', 'My Pitch board']);
        expect([a.from?.file, b.from?.file]).toEqual(['Year 3 bells.json', 'Year 4 bells.seesong']);
        expect(a.from?.digest).not.toBe(b.from?.digest);
        expect('file' in partOf(one, { id: 'one' }).from!).toBe(false);
        expect(validateArrangement(piece([a, b], { time: null }))).toEqual([]);
    });

    it('is shown as its board showed it: a stave\'s colours and its pitches under the notes are the board\'s own', () => {
        expect(partOf({ ...TUNE, stave: { colours: true, names: false } }, { id: 't' }).shown).toEqual({ as: 'stave', colours: true, names: false });
        expect(partOf({ ...TUNE, stave: { colours: false, names: true } }, { id: 't' }).shown).toEqual({ as: 'stave', colours: false, names: true });
    });

    it('the digest tells a rhythm from a tune and a board with its beat from one without', () => {
        expect(digestOf({ ...DRUM, kind: 'pitch' } as unknown as BoardResource)).not.toBe(digestOf(DRUM));
        expect(digestOf({ ...BELLS, sound: { ...BELLS.sound, beat: !BELLS.sound.beat } })).not.toBe(digestOf(BELLS));
    });
});

describe('what a lane shows: what the reading found unguarded', () => {
    it('the stave says in words what it cannot write: five beats in a bar, a tune written in bars of five, a key it has not got', () => {
        expect(why(piece([showing(bellsPart, STAVE)], { time: 5 }), 'bells')).toBe('The stave here writes 2, 3 or 4 beats in a bar, and this piece has 5.');
        const five = made('infive', tuneMusic(60, 5, [[1, 0, 4], [2, 0, 1]], { bars: true, tonal: 'key' }), STAVE);
        expect(validateArrangement(piece([five], { time: 5 }))).toEqual([]);
        expect(why(piece([five], { time: 5 }), 'infive')).toBe('The stave here cannot write "Infive" as it is: its key, its time or one of its notes is not one this stave writes.');
        // As cards it is five beats like any other.
        expect(rows(cardsOf(piece([showing(five, { as: 'cards', set: 'syllables' })], { time: 5 }), 'infive')).map((r) => [r[0], r[1], r[2]])).toEqual([['ta-a-a-a', 0, 4], ['ta', 4, 1]]);
        expect(rows(cardsOf(piece([showing(five, { as: 'cards', set: 'pitch' })], { time: 5 }), 'infive')).map((r) => r[0])).toEqual(['do', 're']);
        const odd = made('odd', tuneMusic(63, 4, [[1, 0, 4]], { bars: true, tonal: 'key' }), { as: 'cards', set: 'pitch' });
        expect(why(piece([odd]), 'odd')).toBe('The key "Odd" is written in is not one the stave here writes, so its scale points cannot be told.');
    });

    it('a note with no bell says so, and is not shown as a rest', () => {
        const two = (set: string) => piece([made('two', tuneMusic(60, 4, [[1, 0, 1], [2, 1, 1]]), { as: 'cards', set })], { time: null });
        expect(why(two('pitch'), 'two')).toBe('A note of "Two" has no bell: they go from do up to the high do.');
        expect(why(two('handsigns'), 'two')).toBe('A note of "Two" has no hand sign: they go from do up to the high do.');
    });

    it('the high do is the high do: a board\'s as it was laid, a written tune\'s where another do is under it', () => {
        const high = partOf(boardOf('pitch', 'High', [['do', 1], ['do-high', 1], ['sol', 2]], { tonic: 60 }), { id: 'high', name: 'High' });
        const cards = (p: Part, set: string, time: number | null = null) => rows(cardsOf(piece([showing(p, { as: 'cards', set })], { time }), p.id)).map((r) => r[0]);
        expect(cards(high, 'pitch')).toEqual(['do', 'do-high', 'sol']);
        expect(cards(high, 'handsigns')).toEqual(['hand-do', 'hand-do-high', 'hand-sol']);
        // Written in C from middle C to the C above: the upper one is the high do. In G the stave shows one G, and it is do.
        const inC = partOf(staveMusicOf(tuneFrom([[-2, 1], [5, 1], [-2, 2]], { tonic: 60 }), { title: 'Two dos', tempo: 80 }), { id: 'dos', name: 'Dos' });
        expect(cards(inC, 'pitch', 4)).toEqual(['do', 'do-high', 'do']);
        expect(cards(inC, 'handsigns', 4)).toEqual(['hand-do', 'hand-do-high', 'hand-do']);
        expect(cards(tunePart, 'pitch', 4)).toEqual(['do', 're', 'ti', 'shh', 'do']);
    });

    it('a tune written on the stave is drawn as the part says: its colours and its pitches under the notes', () => {
        const drawn = staveNotes(piece([showing(tunePart, { as: 'stave', colours: true, names: false })]), 'tune');
        expect([drawn.colours, drawn.names]).toEqual([true, false]);
        expect([WRITTEN.colours, WRITTEN.names]).toEqual([false, true]);
    });

    it('a board of bells on a stave with bars is written in the stave\'s key for its do, in the bell colours where the part says', () => {
        // Do on the D above middle C: the stave's D major is filed an octave lower (50), and the notes are where they sound.
        const inD = partOf(boardOf('pitch', 'In D', [['do', 2], ['mi', 2]], { tonic: 62 }), { id: 'ind', name: 'Ind' });
        const drawn = staveNotes(piece([showing(inD, { as: 'stave', colours: true, names: true }), tunePart]), 'ind');
        expect(drawn).toEqual({ time: 4, tonic: 50, colours: true, names: true, notes: [{ at: 0, beats: 2, step: -1 }, { at: 2, beats: 2, step: 1 }] });
        expect((inD.music.definition as PitchDefinition).tonic).toBe(62);
        // Written pitches have no scale points, so they have no bell colours whatever the part says.
        const notes = partOf(boardOf('pitches', 'Notes', [['pitch-c4', 1], ['pitch-g4', 2]]), { id: 'notes', name: 'Notes' });
        expect(staveNotes(piece([showing(notes, { as: 'stave', colours: true, names: true })], { time: null }), 'notes').colours).toBe(false);
        expect(staveNotes(piece([showing(bellsPart, { as: 'stave', colours: true, names: true })], { time: null }), 'bells').colours).toBe(true);
    });

    it('in a piece with no bars a held note\'s syllables are cut where a line of the lanes ends: every eight beats in rows, every four in the grid', () => {
        // Two, four and four beats: the second note crosses beat 4 and the third beat 8.
        const held = showing(partOf(boardOf('pitch', 'Held', [['do', 2], ['re', 4], ['mi', 4]], { tonic: 60 }), { id: 'held', name: 'Held' }), { as: 'cards', set: 'syllables' });
        const a = piece([held], { time: null });
        const said = (style?: 'lanes' | 'lanesGrid') => { const l = laneOf(a, held, style); return l.ok && l.as === 'cards' ? l.items.map((i) => [i.card, i.at, i.beats, i.tied]) : []; };
        expect(said('lanes')).toEqual([['ta-a', 0, 2, false], ['ta-a-a-a', 2, 4, false], ['ta-a', 6, 2, false], ['ta-a', 8, 2, true]]);
        expect(said('lanesGrid')).toEqual([['ta-a', 0, 2, false], ['ta-a', 2, 2, false], ['ta-a', 4, 2, true], ['ta-a', 6, 2, false], ['ta-a', 8, 2, true]]);
        expect(said()).toEqual(said('lanes'));
        // In a piece with bars it is the bar lines, whichever the layout.
        const barred = (style: 'lanes' | 'lanesGrid') => { const l = laneOf(piece([held], { time: 3 }), held, style); return l.ok && l.as === 'cards' ? l.items.map((i) => [i.card, i.at, i.tied]) : []; };
        expect(barred('lanes')).toEqual([['ta-a', 0, false], ['ta', 2, false], ['ta-a', 3, true], ['ta', 5, true], ['ta-a', 6, false], ['ta', 8, true], ['ta', 9, true]]);
        expect(barred('lanesGrid')).toEqual(barred('lanes'));
        // And the three lanes are given the same layout they are drawn in.
        const three = (style: 'lanes' | 'lanesGrid') => asThreeLanes(piece([held, { ...showing(held, { as: 'stave', colours: false, names: true }), id: 'middle' }, { ...showing(held, { as: 'cards', set: 'pitch' }), id: 'under' }], { time: null }), style);
        const rhythm = (style: 'lanes' | 'lanesGrid') => { const t = three(style); return t.ok ? t.lanes.rhythm.map((i) => [i.card, i.at]) : []; };
        expect(rhythm('lanes')).toEqual([['ta-a', 0], ['ta-a-a-a', 2], ['ta-a', 6], ['ta-a', 8]]);
        expect(rhythm('lanesGrid')).toEqual([['ta-a', 0], ['ta-a', 2], ['ta-a', 4], ['ta-a', 6], ['ta-a', 8]]);
    });

    it('a rhythm\'s rest of several beats is a Shh on each of them, all the one event', () => {
        const gapped: PartMusic = { kind: 'rhythm', bars: false, definition: { version: 1, id: 'my-board', title: 'Gapped', tempo: 60, beatsPerBar: 4, countIn: 4, events: [
            { id: 'a', beats: 1, onsets: [[0, 1]] }, { id: 'gap', beats: 3, onsets: [] }, { id: 'b', beats: 1, onsets: [[0, 1]] },
        ] } };
        const a = piece([{ ...drumPart, id: 'gapped', music: gapped, from: null }], { time: null });
        expect(validateArrangement(a)).toEqual([]);
        expect(rows(cardsOf(a, 'gapped'))).toEqual([['ta', 0, 1, 'a#0'], ['shh', 1, 1, 'gap#0'], ['shh', 2, 1, 'gap#0'], ['shh', 3, 1, 'gap#0'], ['ta', 4, 1, 'b#0']]);
    });

    it('a part that comes in late and rests to the end rests from where its own music ends, in its cards and on the stave', () => {
        const late = entering(bellsPart, 2, 'silent');
        expect(rows(cardsOf(piece([tunePart, late]), 'bells'))).toEqual([['do', 2, 2, 'card-1#0'], ['sol', 4, 2, 'card-2#0'], ['shh', 6, 1, null], ['shh', 7, 1, null]]);
        expect(placementOf(piece([tunePart, late]), late)).toEqual({ from: 2, to: 8, repeats: [] });
        // Played once it has finished where its music ends, and its place in the piece ends there.
        expect(placementOf(piece([tunePart, entering(bellsPart, 2, 'once')]), entering(bellsPart, 2, 'once'))).toEqual({ from: 2, to: 6, repeats: [] });
        expect(staveNotes(piece([tunePart, showing(late, STAVE)]), 'bells').notes).toEqual([
            { at: 2, beats: 2, step: -2 }, { at: 4, beats: 2, step: 2 }, { at: 6, beats: 1, step: null }, { at: 7, beats: 1, step: null },
        ]);
        // A tune written in bars rests to the end as a board does: a rest in every box after it, to the piece's last.
        const long = partOf(boardOf('pitch', 'Long', [['do', 4], ['re', 4], ['mi', 4], ['do', 4]]), { id: 'long' });
        const resting = staveNotes(piece([long, entering(tunePart, 0, 'silent')]), 'tune');
        expect(resting.notes.slice(WRITTEN.notes.length)).toEqual(Array.from({ length: 8 }, (_, i) => ({ at: 8 + i, beats: 1, step: null })));
        expect(barEndOf(resting as StaveTune)).toBe(16);
    });

    it('the middle of three lanes that cannot show its part says why itself', () => {
        const flat = showing(partOf(boardOf('pitch', 'Flat', [['do', 1]], { tonic: 63 }), { id: 'flat', name: 'Flat' }), STAVE);
        const told = asThreeLanes(piece([drumPart, flat, bellsPart], { time: null }));
        expect(told.ok === false ? told.why : '').toMatch(/^"Flat" cannot be shown on the stave\. The key is E flat, which has three flats\./);
    });
});

describe('a piece in bars, on the stave: what the reading found', () => {
    const six = boardOf('syllables', 'Six', [['ta'], ['ta'], ['ta-a'], ['ta'], ['ta']]);
    const oneBar = staveMusicOf(tuneFrom([[2, 1], [3, 1], [4, 2]], { tonic: 60 }), { title: 'One bar', tempo: 80, sound: 'bell' });

    it('the piece ends on a bar line, so a tune that rests to the end is written in whole bars and nothing stands past the last', () => {
        const drum = showing(partOf(six, { id: 'drum', name: 'Drum' }), CARDS);
        const tune = entering(partOf(oneBar, { id: 'tune', name: 'Tune' }), 0, 'silent');
        const a = piece([drum, tune]);
        expect(validateArrangement(a)).toEqual([]);
        expect(lengthOf(a)).toBe(8);
        expect(findingsOf(a).map((f) => f.message)).toEqual(['The piece goes on to the end of bar 2: "Drum" ends 2 beats before.']);
        const drawn = staveNotes(a, 'tune') as StaveTune;
        expect(barEndOf(drawn)).toBe(8);
        // Its second bar is a bar of rest, and the piece plays the whole of it.
        expect(restsOf(drawn)).toEqual([{ at: 4, beats: 4, kind: 'bar' }]);
        // The drum has finished after six beats and shows nothing more; the beat goes on to the bar line.
        expect(rows(cardsOf(a, 'drum')).map((r) => r[1])).toEqual([0, 1, 2, 4, 5]);
        expect(soundOf(a).clicks).toHaveLength(12);
    });

    it('a part that plays once has finished where its music ends: on a stave with bars that bar is filled with rests, as written music is, and nothing is written after it', () => {
        const three = partOf(boardOf('pitch', 'Three', [['do', 2], ['sol', 1]], { tonic: 60 }), { id: 'bells', name: 'Bells' });
        const long = partOf(boardOf('syllables', 'Long', [['ta-a-a-a'], ['ta-a-a-a']]), { id: 'long', name: 'Long' });
        const a = piece([long, showing(three, STAVE)]);
        // In its cards it shows nothing after its third beat.
        expect(rows(cardsOf(piece([long, three]), 'bells')).map((r) => [r[0], r[1], r[2]])).toEqual([['do', 0, 2], ['sol', 2, 1]]);
        const drawn = staveNotes(a, 'bells') as StaveTune;
        // No rest is added to its music: the two notes are all the lane was given.
        expect(drawn.notes).toEqual([{ at: 0, beats: 2, step: -2 }, { at: 2, beats: 1, step: 2 }]);
        // The stave fills the bar it ended in, and stops there: the piece's second bar is not written for it.
        expect(restsOf(drawn)).toEqual([{ at: 3, beats: 1, kind: 'crotchet' }]);
        expect(barEndOf(drawn)).toBe(4);
        expect(lengthOf(a)).toBe(8);
    });
});

describe('what the piece sounds like: what the reading found', () => {
    const organ = (id: string) => partOf(boardOf('pitch', id, [['do', 4]], { sound: 'organ', tonic: 60 }), { id });
    const LOUD = piece(['one', 'two', 'three', 'four', 'five', 'six'].map(organ), { time: null });
    const withSound = (a: Arrangement, id: string, sound: Partial<Part['sound']>): Arrangement => ({ ...a, parts: a.parts.map((p) => (p.id === id ? hearing(p, sound) : p)) });

    it('the piece is brought down by one number, whatever is heard of it: muting a part, or hearing one alone, makes no other louder', () => {
        const all = mixOf(LOUD);
        expect(all.master).toBeLessThan(0.7);
        expect(all.held).toBe(1);
        const others = [
            mixOf(withSound(LOUD, 'six', { muted: true })),
            mixOf(withSound(LOUD, 'six', { solo: true })),
            mixOf(withSound(LOUD, 'six', { volume: 10 })),
            mixOf(LOUD, { only: 'one' }),
            mixOf(LOUD, { without: 'six' }),
            mixOf({ ...LOUD, beat: false }),
        ];
        for (const m of others) expect([m.master, m.held, m.seconds]).toEqual([all.master, 1, all.seconds]);
        // Five of the six organs are five sixths as loud as the six were: nothing was turned up to fill the room. Heard
        // with no click at all (the beat off and no count-in), so that the organs are all there is to measure.
        const BARE: Arrangement = { ...LOUD, beat: false, countIn: 0 };
        const bare = mixOf(BARE);
        expect(bare.master).toBeCloseTo(all.master, 12);
        const raw = (hear: Parameters<typeof soundOf>[1], a = BARE) => { const s = soundOf(a, hear); return mixHits(s.sounds, s.seconds); };
        expect(apart(mixOf(BARE, { without: 'six' }).samples, raw({ without: 'six' }).map((v) => v * bare.master))).toBe(0);
        expect(peakOf(mixOf(BARE, { without: 'six' }).samples)).toBeCloseTo(peakOf(bare.samples) * 5 / 6, 6);
        expect(peakOf(mixOf(BARE, { only: 'one' }).samples)).toBeCloseTo(peakOf(bare.samples) / 6, 6);
        // With the beat off and the count-in left, the count-in's clicks are in the mix and nothing else is added.
        const counted = soundOf({ ...LOUD, beat: false }, { without: 'six' });
        expect(counted.clicks).toHaveLength(LOUD.countIn);
        expect(apart(mixOf({ ...LOUD, beat: false }, { without: 'six' }).samples, mixHits([...counted.clicks, ...counted.sounds], counted.seconds).map((v) => v * all.master))).toBeLessThan(1e-12);
    });

    it('the whole piece is never held, to the last bit: the one number brings it to the ceiling as nearly as numbers multiply', () => {
        // Pieces whose peak times their master number is the ceiling and one bit more: a second number just under 1 would
        // be a second level in every resource made of the piece, for nothing.
        const bells = (id: string) => partOf(boardOf('pitch', id, [['do', 1], ['mi', 1], ['sol', 2]], { sound: 'bell', tonic: 60 }), { id });
        const held = (id: string) => partOf(boardOf('pitch', id, [['do', 4]], { sound: 'organ', tonic: 60 }), { id });
        const struck = (id: string, instrument: string) => partOf(boardOf('syllables', id, [['ta'], ['ta-di'], ['ta-ka-di-mi'], ['ta']], { instrument }), { id });
        const pieces = [
            piece(['one', 'two', 'three', 'four', 'five', 'six'].map(bells), { time: null }),
            piece([...['a', 'b', 'c', 'd'].map((id) => struck(id, 'claves')), ...['e', 'f', 'g', 'h'].map(held)], { time: null }),
            piece([...['a', 'b', 'c', 'd'].map((id) => struck(id, 'drum')), ...['e', 'f', 'g', 'h'].map(held)], { time: null }),
            LOUD,
        ];
        for (const a of pieces) {
            const m = mixOf(a);
            expect(m.master).toBeLessThan(1);
            expect(m.held).toBe(1);
            expect(peakOf(m.samples)).toBeCloseTo(MIX_CEILING, 9);
        }
    });

    it('a mix that would still pass the ceiling is held: two hand drums and two xylophones are louder without the beat than with it', () => {
        const drum = (id: string) => partOf(boardOf('syllables', id, [['ta'], ['ta-di'], ['ta-ka-di-mi'], ['ta']], { instrument: 'drum' }), { id });
        const xylophone = (id: string) => partOf(boardOf('pitch', id, [['do', 4]], { sound: 'xylophone', tonic: 60 }), { id });
        const withBeat = piece([drum('d1'), drum('d2'), xylophone('x1'), xylophone('x2')], { time: null });
        const without: Arrangement = { ...withBeat, beat: false };
        const all = mixOf(withBeat), quiet = mixOf(without);
        // One number for the piece, with its beat or without: worked out with the beat, which every resource may have.
        expect(all.master).toBeLessThan(0.9);
        expect(quiet.master).toBe(all.master);
        expect(all.held).toBe(1);
        // Without the clicks the drums' first sounds are a little louder than with them: under the one number alone the
        // mix would pass the ceiling. It is held to it, and says by how much.
        const raw = soundOf(without);
        const unheld = peakOf(mixHits(raw.sounds, raw.seconds)) * all.master;
        expect(unheld).toBeGreaterThan(MIX_CEILING);
        expect(quiet.held).toBeCloseTo(MIX_CEILING / unheld, 12);
        expect(quiet.held).toBeLessThan(0.99);
        expect(peakOf(quiet.samples)).toBeCloseTo(MIX_CEILING, 9);
        // What is held is the count-in's clicks and the parts: the beat under the parts is all that was left out.
        expect(raw.clicks).toHaveLength(withBeat.countIn);
        expect(apart(quiet.samples, mixHits([...raw.clicks, ...raw.sounds], raw.seconds).map((v) => v * all.master * quiet.held))).toBeLessThan(1e-12);
    });

    it('two notes of one pitch held for different lengths are two sounds: the organ holds each as long as its own card says', () => {
        const board = boardOf('pitch', 'Long and short', [['do', 4], ['do', 1], ['do', 4]], { sound: 'organ', tonic: 60 });
        const a = piece([partOf(board, { id: 'held', name: 'Held' })], { time: null });
        const own = pitchHitsOf({ ...(board.definition as PitchDefinition), tempo: 80, countIn: 4 }, 'organ');
        const here = soundOf(a);
        expect(here.sounds.map((h) => h.voice.length)).toEqual(own.bells.map((h) => h.voice.length));
        expect(here.sounds[0].voice.length).toBeGreaterThan(here.sounds[1].voice.length);
        // The two long ones are the one sound, struck twice; the short one is another.
        expect(here.sounds[2].voice).toBe(here.sounds[0].voice);
        expect(here.sounds[1].voice).not.toBe(here.sounds[0].voice);
        expect(apart(mixHits(here.sounds, here.seconds), mixHits(own.bells, here.seconds))).toBe(0);
    });

    it('the track is one length whatever is heard of it: to the last sound of every part, heard or not', () => {
        // A bell on the last beat rings on past the piece's own tail; the drum alone would end sooner.
        const drum = partOf(boardOf('syllables', 'Four', [['ta'], ['ta'], ['ta'], ['ta']]), { id: 'drum', name: 'Drum' });
        const bell = hearing(made('bell', tuneMusic(60, 4, [[null, 0, 3], [1, 0, 1]]), { as: 'cards', set: 'pitch' }), { voice: 'bell' });
        const a = piece([drum, bell], { tempo: 160, countIn: 0, time: null });
        const whole = soundOf(a).seconds;
        expect(whole).toBeCloseTo(3 * 0.375 + 1.4 + 0.1, 10);
        for (const hear of [{ without: 'bell' }, { only: 'drum' }, { only: 'bell' }, { without: 'drum' }] as const) {
            expect(soundOf(a, hear).seconds, JSON.stringify(hear)).toBe(whole);
            expect(mixOf(a, hear).samples, JSON.stringify(hear)).toHaveLength(Math.round(whole * 44100));
        }
        expect(soundOf(withSound(a, 'bell', { muted: true })).seconds).toBe(whole);
    });

    it('what is asked for by name is what is mixed', () => {
        const { clicks, seconds } = soundOf(BAND);
        const tune = mixOf(BAND, { only: 'tune' });
        expect(apart(tune.samples, mixHits([...clicks, ...soundOf(BAND, { only: 'tune' }).sounds], seconds))).toBe(0);
        expect(apart(tune.samples, mixOf(BAND).samples)).toBeGreaterThan(0.1);
        expect(apart(mixOf(BAND, { without: 'tune' }).samples, mixHits([...clicks, ...soundOf(BAND, { without: 'tune' }).sounds], seconds))).toBe(0);
        // A part turned down as far as it goes without being off is still heard, a hundredth as loud.
        const quiet = soundOf(withSound(BAND, 'bells', { volume: 1 })).sounds;
        expect(quiet).toHaveLength(14);
        expect(quiet.slice(-2).map((h) => h.gain)).toEqual([0.3 * 0.01, 0.3 * 0.01]);
    });

    it('a rhythm\'s instrument takes its turns through its own part, so a part sounds the same alone as among the others', () => {
        // Three claps, then another part of claps: the second starts on the first of the clap's variants, as its own board does.
        const one = hearing(partOf(boardOf('syllables', 'One', [['ta'], ['ta-di']]), { id: 'one' }), { voice: 'clap' });
        const two = hearing(partOf(boardOf('syllables', 'Two', [['ta'], ['ta'], ['ta'], ['ta'], ['ta']]), { id: 'two' }), { voice: 'clap' });
        const a = piece([one, two], { time: null });
        const all = soundOf(a).sounds.map((h) => h.voice);
        const [first, second] = [all.slice(0, 3), all.slice(3)];
        expect(second).toHaveLength(5);
        expect(second[0]).toBe(first[0]);
        expect(second[1]).toBe(first[1]);
        expect(second[4]).toBe(second[0]);
        expect(new Set(second.slice(0, 4)).size).toBe(4);
        // Heard alone it is struck with the same turns, sound for sound.
        const alone = soundOf(a, { only: 'two' }).sounds;
        expect(alone.map((h) => h.at)).toEqual(soundOf(a).sounds.slice(3).map((h) => h.at));
        expect(new Set(alone.slice(0, 4).map((h) => h.voice)).size).toBe(4);
        expect(alone[4].voice).toBe(alone[0].voice);
        const own = hitsOf({ ...(two.music.definition as RhythmDefinition), tempo: 80, countIn: 4 });
        expect(apart(mixHits(soundOf(a, { only: 'two' }).sounds, 9), mixHits(own.claps, 9))).toBe(0);
    });

    it('a sound struck many times is one voice, worked out once, and the mix is the same to the last bit', () => {
        // One bell a beat, again and again, under sixty-four beats: sixty-four hits of the one voice.
        const long = partOf(boardOf('syllables', 'Long', Array.from({ length: 16 }, () => ['ta-a-a-a'] as const)), { id: 'long' });
        const bell = entering(partOf(boardOf('pitch', 'One', [['do', 1]], { tonic: 60 }), { id: 'bell' }), 0, 'ostinato');
        const a = piece([long, bell], { time: null });
        const { clicks, sounds, seconds } = soundOf(a);
        const bells = soundOf(a, { only: 'bell' }).sounds;
        expect(bells).toHaveLength(64);
        expect(new Set(bells.map((h) => h.voice)).size).toBe(1);
        expect(new Set(clicks.map((h) => h.voice)).size).toBe(1);
        expect(apart(mixOf(a).samples, mixHits([...clicks, ...sounds], seconds))).toBe(0);
        // addHits is mixHits to the bit, and asks a voice for each of its samples once however often it is struck.
        const into = new Float64Array(Math.round(seconds * 44100));
        addHits(into, [...clicks, ...sounds]);
        expect(apart(into, mixHits([...clicks, ...sounds], seconds))).toBe(0);
        let asked = 0;
        const counted: Voice = { length: 0.01, at: (t) => { asked++; return Math.sin(t * 5000); } };
        const out = new Float64Array(44100);
        addHits(out, Array.from({ length: 1000 }, (_, i) => ({ at: i / 1000, voice: counted, gain: 0.001 })));
        expect(asked).toBe(441);
        expect(samplesOf(counted)).toHaveLength(441);
        // A sound before the start or over the end is added for as much of it as is on the track.
        const edge = new Float64Array(10);
        addHits(edge, [{ at: -3 / 44100, voice: { length: 5 / 44100, at: () => 1 }, gain: 1 }, { at: 8 / 44100, voice: { length: 5 / 44100, at: () => 1 }, gain: 2 }]);
        expect([...edge]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 2, 2]);
    });

    it('several resources are made of one piece with its sounds worked out once: each is what a mix of its own would be', () => {
        const mixer = mixerOf(BAND);
        expect([mixer.master, mixer.seconds]).toEqual([1, soundOf(BAND).seconds]);
        for (const hear of [null, { only: 'drum' }, { without: 'drum' }, { only: 'bells' }] as const) {
            const made_ = mixer.mix(hear);
            expect(apart(made_.samples, mixOf(BAND, hear).samples), JSON.stringify(hear)).toBe(0);
            expect([made_.master, made_.held, made_.seconds]).toEqual([1, 1, mixer.seconds]);
        }
        // What one mix was given is its own: a second is not changed by writing on the first.
        const first = mixer.mix();
        first.samples.fill(9);
        expect(peakOf(mixer.mix().samples)).toBeLessThan(1);
        const loud = mixerOf(LOUD);
        expect(apart(loud.mix().samples, mixOf(LOUD).samples)).toBe(0);
        loud.mix().samples.fill(9);
        expect(peakOf(loud.mix().samples)).toBeCloseTo(MIX_CEILING, 12);
    });

    it('the number that keeps a mix under the ceiling is 1 until the ceiling is passed', () => {
        expect([roomFor(0), roomFor(0.5), roomFor(MIX_CEILING)]).toEqual([1, 1, 1]);
        expect(roomFor(1.96)).toBe(0.5);
        expect(roomFor(1)).toBe(MIX_CEILING);
    });

    it('a part this version cannot play is left out of the room the piece is given, and still said when it is to be heard', () => {
        const odd = piece([hearing(drumPart, { voice: 'kazoo' }), tunePart]);
        expect(() => mixerOf(odd)).not.toThrow();
        expect(() => mixerOf(odd).mix()).toThrow('There is no instrument called "kazoo" to play "Drum".');
        expect(apart(mixerOf(odd).mix({ only: 'tune' }).samples, mixOf(piece([tunePart]), { only: 'tune' }).samples)).toBe(0);
    });
});
