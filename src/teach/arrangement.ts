// An arrangement (src/music/arrangement.ts) and the app as it stands: how a board made in Rhythm, Pitch or Notation
// becomes a part, what a part's lane shows, and what the piece sounds like.
//
// Everything here is the app's own, used as it is: a board's music as its project keeps it (src/project/resources.ts),
// the cards and which note or rhythm each one is (resource-sets.ts, cards.ts, pitch-cards.ts), the stave's reading of a
// tune (src/notation/stave-board.ts, board-stave.ts), the syllables a held note is said with (lanes.ts), the
// instruments and pitched sounds (instruments.ts, pitch-sounds.ts), the levels (src/audio/levels.ts) and the mixer
// (src/audio/synth.ts). What is new is only that there are several parts, each in its own place on one timeline.
//
// - `partOf` brings a board's music in as a part. It is a copy: nothing done to the part reaches the board, and the
//   board is not touched by being read. What the copy's numbers mean is said from what the board was made as, and a
//   digest of the board's music as it was is kept, so the copy can be told from the board as it is later.
// - `laneOf` is what a part's lane shows: its cards, each on its own beat of the piece, or its tune on the stave. A
//   part that has not come in yet, or that rests to the end, shows a rest on each of those beats. They are not events
//   of its music, and are marked so. A part that has finished shows nothing more.
// - `soundOf` and `mixOf` are what is heard: each part on its own sound at its own level, on the piece's one beat.
//
// Pure: no page, no audio context.

import { sha256Bytes, toHex } from '../assets/sha256';
import { LEVELS } from '../audio/levels';
import { mixHits, peakOf, type Hit } from '../audio/synth';
import { beatsPerLine, type LanesStyle } from '../lanes/layout';
import {
    lengthOf, levelsOf, ownBeats, placedEvents, scheduleOf, timedEvents,
    type Arrangement, type Hear, type Part, type PartMusic, type Representation, type Tonal,
} from '../music/arrangement';
import { frequencyOf, midiOf, type PitchDefinition } from '../music/pitch';
import { shapeOf, type RhythmDefinition } from '../music/rhythm';
import { FREE, isBeatsPerBar, staveKeyOf, tuneOf, type DrawnTune, type TuneNote } from '../notation/stave-board';
import type { BoardResource } from '../project/resources';
import { boardOnStave } from './board-stave';
import { FRUIT_CARDS } from './cards';
import { clickHits, tracksSeconds } from './compile';
import { instrumentFor } from './instruments';
import { REST_CARD, bellOf, saidCards, type LaneItem, type Lanes } from './lanes';
import { BELL_CARDS, noteKey } from './pitch-cards';
import { pitchSoundFor } from './pitch-sounds';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES, SYLLABLE_RESOURCES } from './resource-sets';

/** Something about a part that cannot be done, in words a teacher can act on. */
export class PartError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PartError';
    }
}

// ---- A board's music as a part ----

/** What a tune's tonic is, by the cards its board was made from: bells and hand signs are scale points heard where do is put; note cards are written pitches. */
const TONAL_OF_SET: Readonly<Record<string, Tonal>> = { pitch: 'do', handsigns: 'do', notation: 'written', pitches: 'written' };

/** JSON with every object's keys in order, so the same music gives the same text however it was put together. */
function stable(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (typeof value === 'object' && value !== null) {
        const rec = value as Record<string, unknown>;
        return `{${Object.keys(rec).filter((k) => rec[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(rec[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

/**
 * A digest of a board's music as its project keeps it: what it was made from, its tune or rhythm, how it was played and,
 * for a tune written on the stave, how its notes are shown. The same board gives the same digest; any change to it gives
 * another.
 */
export function digestOf(resource: BoardResource): string {
    const { kind, set, definition, sound, stave } = resource;
    return `sha256:${toHex(sha256Bytes(new TextEncoder().encode(stable({ kind, set, definition, sound, stave }))))}`;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * A board's music, as its project keeps it, brought in as a part.
 *
 * The part's music is a copy of the board's, whole: its notes or sounds, their lengths and rests, its own tempo, bars
 * and tonic, each as it was. What they mean is said beside it. A tune written on the stave is written in bars, in a key.
 * A board of cards has no bars; its bells and hand signs are scale points and its tonic is where do sounds; its note
 * cards are written pitches with no do. A rhythm has no pitch, and is given none.
 *
 * It starts as it was made: heard on the board's own instrument or sound, at full level; shown as the board showed it;
 * coming in on the piece's first beat and played once. Nothing repeats until a teacher says so.
 *
 * `id` names the part for good in its arrangement, `name` is what its lane is called (the board's title if left out),
 * and `on` is when it is brought in, where that is to be kept.
 */
export function partOf(resource: BoardResource, as: { readonly id: string; readonly name?: string; readonly on?: string }): Part {
    let music: PartMusic;
    const written = resource.stave !== undefined;
    if (resource.kind === 'rhythm') {
        music = { kind: 'rhythm', definition: clone(resource.definition) as RhythmDefinition, bars: false };
    } else {
        const tonal: Tonal | undefined = written ? 'key' : (Object.hasOwn(TONAL_OF_SET, resource.set) ? TONAL_OF_SET[resource.set] : undefined);
        if (!tonal) throw new PartError(`This tune was made from cards this version does not know ("${resource.set.slice(0, 40)}"), so what its notes are cannot be said.`);
        music = { kind: 'pitch', definition: clone(resource.definition) as PitchDefinition, bars: written, tonal };
    }
    const voice = resource.kind === 'rhythm' ? resource.sound.instrument : resource.sound.sound;
    if (!voice) throw new PartError('What this board is played with is not named.');
    const shown: Representation = resource.stave
        ? { as: 'stave', colours: resource.stave.colours, names: resource.stave.names }
        : { as: 'cards', set: resource.set };
    return {
        id: as.id,
        name: as.name ?? resource.definition.title,
        music,
        from: { set: written ? 'stave' : resource.set, title: resource.definition.title, digest: digestOf(resource), ...(as.on !== undefined ? { on: as.on } : {}) },
        entry: { at: 0, whenShorter: 'once' },
        sound: { voice, volume: 100, muted: false, solo: false },
        shown,
    };
}

// ---- What a part's lane shows ----

/** A card in a part's lane, on its beat of the piece. */
export interface PartItem extends LaneItem {
    /** The event of the part's music it shows. Null for a beat the part waits or rests through: no event of its music is there. */
    readonly event: { readonly id: string; readonly pass: number } | null;
}

/** What a part's lane shows: cards, each on its beat of the piece; or its tune as the stave draws it; or why it cannot be shown so. */
export type LaneContent =
    | { readonly ok: true; readonly as: 'cards'; readonly items: readonly PartItem[] }
    | { readonly ok: true; readonly as: 'stave'; readonly tune: DrawnTune }
    | { readonly ok: false; readonly why: string };

const no = (why: string): LaneContent => ({ ok: false, why });

/** The card of each shape of a rhythm's event (shapeOf), in the sets a rhythm is shown with: the fruit characters and the syllables. */
const RHYTHM_CARDS: Readonly<Record<string, ReadonlyMap<string, string>>> = {
    rhythm: new Map(Object.entries(FRUIT_CARDS.cards).map(([shape, card]) => [shape, card.id])),
    syllables: new Map(SYLLABLE_RESOURCES.cards.map((c) => [shapeOf({ beats: CARD_LENGTH[c.id] ?? 1, onsets: CARD_BEATS[c.id] }), c.id])),
};
/** The card of each scale point ("1:0" is do, "1:1" the high do), in the sets that are scale points: the bells and the hand signs. */
const SCALE_CARDS: Readonly<Record<string, ReadonlyMap<string, string>>> = {
    pitch: new Map(Object.entries(BELL_CARDS.cards).filter(([key]) => key !== 'rest').map(([key, card]) => [key, card.id])),
    handsigns: new Map(Object.entries(CARD_NOTES).filter(([id]) => id.startsWith('hand-')).map(([id, n]) => [`${n.degree}:${n.octave}`, id])),
};
/** The card of each written pitch (a MIDI note), in the sets that are written pitches: the stave cards and the pitch cards. */
const WRITTEN_CARDS: Readonly<Record<string, ReadonlyMap<number, string>>> = {
    notation: new Map(Object.entries(CARD_PITCHES).filter(([id]) => id.startsWith('staff-')).map(([id, midi]) => [midi, id])),
    pitches: new Map(Object.entries(CARD_PITCHES).filter(([id]) => id.startsWith('pitch-')).map(([id, midi]) => [midi, id])),
};

/**
 * The card each event of a part's music is shown with in a set, by the event's id; a string saying why not where the
 * set has no card for one of them, or is not for this music at all. A rest has no card of its own in any set: it is
 * the Shh on each of its beats, as it is in the lanes of a tune.
 */
function cardsOfMusic(part: Part, set: string): Map<string, string | 'said' | null> | string {
    const out = new Map<string, string | 'said' | null>();
    const m = part.music;
    if (m.kind === 'rhythm') {
        const cards = Object.hasOwn(RHYTHM_CARDS, set) ? RHYTHM_CARDS[set] : undefined;
        if (!cards) return `"${part.name}" is a rhythm, and these cards are not rhythm cards.`;
        for (const e of m.definition.events) {
            if (e.onsets.length === 0) { out.set(e.id, null); continue; }
            const card = cards.get(shapeOf(e));
            if (card === undefined) return `"${part.name}" has a rhythm these cards have no card for (${e.beats === 1 ? 'a beat' : `${e.beats} beats`} with ${e.onsets.length === 1 ? 'one sound' : `${e.onsets.length} sounds`}).`;
            out.set(e.id, card);
        }
        return out;
    }
    // A tune's rhythm, said in syllables as the lanes of a tune say it: a held note is the longest cards that fit, tied.
    if (set === 'syllables') {
        for (const e of m.definition.events) out.set(e.id, e.degree === null ? null : 'said');
        return out;
    }
    if (Object.hasOwn(SCALE_CARDS, set)) {
        if (m.tonal === 'written') return `"${part.name}" is written pitches, which have no do, so it has no ${set === 'pitch' ? 'bells' : 'hand signs'}.`;
        // A board of bells or hand signs: each note the card it was on the board, do and the high do as they were laid.
        // A tune written on the stave: each note its scale point in the tune's key, as the lanes of a tune show it
        // (bellOf), where the high do is the do an octave above another do the stave shows and every other do is do.
        const key = m.tonal === 'key' ? staveKeyOf(m.definition.tonic) : undefined;
        if (m.tonal === 'key' && !key) return `The key "${part.name}" is written in is not one the stave here writes, so its scale points cannot be told.`;
        for (const e of m.definition.events) {
            if (e.degree === null) { out.set(e.id, null); continue; }
            const point = key
                ? (bellOf(key.tonicStep + (e.degree - 1) + 7 * e.octave, key) === BELL_CARDS.cards['1:1'].id ? '1:1' : `${e.degree}:0`)
                : noteKey(e);
            const card = SCALE_CARDS[set].get(point);
            if (card === undefined) return `A note of "${part.name}" has no ${set === 'pitch' ? 'bell' : 'hand sign'}: they go from do up to the high do.`;
            out.set(e.id, card);
        }
        return out;
    }
    if (Object.hasOwn(WRITTEN_CARDS, set)) {
        for (const e of m.definition.events) {
            if (e.degree === null) { out.set(e.id, null); continue; }
            const card = WRITTEN_CARDS[set].get(midiOf(m.definition, e)!);
            if (card === undefined) return `A note of "${part.name}" has no card among these: they are the pitches from middle C up to the C above, with no sharps or flats.`;
            out.set(e.id, card);
        }
        return out;
    }
    return `"${part.name}" is a tune, and these cards are not for a tune.`;
}

/** A part's tune as the stave draws it, where it falls in the piece. */
function staveOf(arr: Arrangement, part: Part, shown: Extract<Representation, { as: 'stave' }>): LaneContent {
    const m = part.music;
    if (m.kind !== 'pitch') return no(`"${part.name}" is a rhythm: it has no pitches to write on the stave.`);
    let once: readonly TuneNote[];
    let made: (notes: readonly TuneNote[]) => DrawnTune;
    if (m.bars) {
        // Written on the stave, in bars: read back as it was written, in its own key and time (the piece's too).
        const tune = tuneOf(m.definition, { colours: shown.colours, names: shown.names });
        if (!tune) return no(`The stave here cannot write "${part.name}" as it is: its key, its time or one of its notes is not one this stave writes.`);
        once = tune.notes;
        made = (notes) => ({ ...tune, notes });
    } else {
        // A board of cards: read as the stave reads a board, with nothing made up. It has no bars of its own, so it is
        // written in the piece's bars where the piece has them, and with none where it has none.
        const read = boardOnStave(m.definition, { keyed: m.tonal !== 'written', colours: shown.colours });
        if (read.ok === false) return no(`"${part.name}" cannot be shown on the stave. ${read.why}`);
        once = read.tune.notes;
        const time = arr.time;
        if (time === null) made = (notes) => ({ ...read.tune, names: shown.names, notes });
        else if (!isBeatsPerBar(time)) return no(`The stave here writes 2, 3 or 4 beats in a bar, and this piece has ${time}.`);
        else made = (notes) => ({ time, tonic: read.tune.key.tonic, colours: read.tune.colours, names: shown.names, notes });
    }
    const end = lengthOf(arr);
    const own = ownBeats(part);
    const notes: TuneNote[] = [];
    const passes = part.entry.whenShorter === 'ostinato' ? Infinity : 1;
    for (let pass = 0, from = part.entry.at; own > 0 && pass < passes && from < end; pass++, from += own) {
        for (const n of once) {
            const at = from + n.at;
            if (at >= end) break;
            notes.push({ at, beats: Math.min(n.beats, end - at), step: n.step });
        }
    }
    // Resting to the end is written: a rest in each box, so the stave goes on to the end of the piece. The beats before
    // it comes in need nothing written: a box with no note in it before a tune's end is a rest as the stave draws it.
    if (part.entry.whenShorter === 'silent') for (let b = part.entry.at + own; b < end; b++) notes.push({ at: b, beats: 1, step: null });
    return { ok: true, as: 'stave', tune: made(notes) };
}

/**
 * What a part's lane shows, where the part falls in the piece. `style` is the lanes' layout, for a piece with no bars:
 * a held note's syllables are cut where a line of the lanes ends, as the stave cuts the note there. In a piece with bars
 * they are cut at its bar lines.
 *
 * As cards: a card for each event on the beat it starts, for the beats it lasts; a rest of its music a Shh on each of
 * its beats. Before the part comes in, and after it where it rests to the end, a Shh on each beat that is no event of
 * its music (`event` is null). After a part that plays once has finished, nothing.
 */
export function laneOf(arr: Arrangement, part: Part, style: LanesStyle = 'lanes'): LaneContent {
    const shown = part.shown;
    if (shown.as === 'stave') return staveOf(arr, part, shown);
    const cut = arr.time ?? beatsPerLine(style, FREE);
    const cards = cardsOfMusic(part, shown.set);
    if (typeof cards === 'string') return no(cards);
    const end = lengthOf(arr);
    const items: PartItem[] = [];
    const rest = (at: number, event: PartItem['event']): PartItem => ({ at, beats: 1, card: REST_CARD, tied: false, event });
    for (let b = 0; b < Math.min(part.entry.at, end); b++) items.push(rest(b, null));
    for (const e of placedEvents(arr, part)) {
        const event = { id: e.id, pass: e.pass };
        const card = cards.get(e.id);
        if (card === null || card === undefined) for (let j = 0; j < e.beats; j++) items.push(rest(e.at + j, event));
        else if (card === 'said') for (const s of saidCards(e, cut)) items.push({ ...s, event });
        else items.push({ at: e.at, beats: e.beats, card, tied: false, event });
    }
    if (part.entry.whenShorter === 'silent') for (let b = part.entry.at + ownBeats(part); b < end; b++) items.push(rest(b, null));
    return { ok: true, as: 'cards', items };
}

/**
 * An arrangement as the lanes are drawn today (src/lanes/draw.ts): cards over the stave over cards, the beats of the
 * piece their columns. It is the three lanes' drawing as it stands, given three parts instead of one tune three ways, so
 * it takes an arrangement of three parts shown in that order and no other; any other is told why. The drawing's labels
 * are still the sections' names: a part's own name on its lane is the drawing's to learn.
 */
export function asThreeLanes(arr: Arrangement, style: LanesStyle = 'lanes'): { readonly ok: true; readonly tune: DrawnTune; readonly lanes: Lanes } | { readonly ok: false; readonly why: string } {
    const order = 'The lanes are drawn as cards, the stave and cards, one under another, so they show a piece of three parts in that order.';
    if (arr.parts.length !== 3) return { ok: false, why: order };
    const [top, middle, bottom] = arr.parts.map((p) => laneOf(arr, p, style));
    if (top.ok === false) return { ok: false, why: top.why };
    if (middle.ok === false) return { ok: false, why: middle.why };
    if (bottom.ok === false) return { ok: false, why: bottom.why };
    if (top.as !== 'cards' || middle.as !== 'stave' || bottom.as !== 'cards') return { ok: false, why: order };
    return { ok: true, tune: middle.tune, lanes: { rhythm: top.items, bells: bottom.items, beats: lengthOf(arr) } };
}

// ---- What is heard ----

/** Quiet after the last note has finished ringing, as a tune's tracks leave (compile-pitch.ts). */
const RING_OUT_SECONDS = 0.1;

/**
 * The piece's sounds: the beat (where the piece has it on), and each part that is heard, on its own instrument or
 * pitched sound, at its own level. A rhythm is struck on each of its sounds, its instrument's variants taking turns
 * through the part as they do through a board. A tune's note sounds at the pitch its own music gives it, in its own key,
 * for as long as it is held. Every sound is where the piece's one tempo puts it (timedEvents).
 *
 * `hear` chooses what is heard over what the parts say of themselves (levelsOf): one part alone, or all but one.
 * A part sounds the same alone as it does among the others.
 */
export function soundOf(arr: Arrangement, hear: Hear = null): { clicks: Hit[]; sounds: Hit[]; seconds: number } {
    const sched = scheduleOf(arr);
    const levels = levelsOf(arr, hear);
    const sounds: Hit[] = [];
    for (const part of arr.parts) {
        const level = levels.get(part.id) ?? 0;
        if (level === 0) continue;
        const timed = timedEvents(arr, part);
        if (part.music.kind === 'rhythm') {
            const instrument = instrumentFor(part.sound.voice);
            if (!instrument) throw new PartError(`There is no instrument called "${part.sound.voice.slice(0, 40)}" to play "${part.name}".`);
            const voices = instrument.voices();
            let n = 0;
            for (const e of timed) for (const at of e.sounds) sounds.push({ at, voice: voices[n++ % voices.length], gain: LEVELS.clap * level });
        } else {
            const sound = pitchSoundFor(part.sound.voice);
            if (!sound) throw new PartError(`There is no sound called "${part.sound.voice.slice(0, 40)}" to play "${part.name}".`);
            for (const e of timed) {
                const hz = frequencyOf(part.music.definition, e);
                if (hz !== null) sounds.push({ at: e.sounds[0], voice: sound.voice(hz, e.end - e.start), gain: LEVELS.bellOverBeat * level });
            }
        }
    }
    const lastRing = sounds.reduce((latest, h) => Math.max(latest, h.at + h.voice.length + RING_OUT_SECONDS), 0);
    return { clicks: arr.beat ? clickHits(sched) : [], sounds, seconds: Math.max(tracksSeconds(sched), lastRing) };
}

/** The loudest a mix is let be: under 1, with a little room. */
export const MIX_CEILING = 0.98;

/**
 * The piece as samples. A board's levels are chosen so that one tune over the beat stays under 1 (src/audio/levels.ts);
 * several parts at once can pass it. Where they would, the whole mix is brought down together by one number (`master`),
 * so nothing is clipped and the parts keep their balance; where they would not, nothing is changed (`master` is 1).
 */
export function mixOf(arr: Arrangement, hear: Hear = null): { samples: Float64Array; seconds: number; master: number } {
    const { clicks, sounds, seconds } = soundOf(arr, hear);
    const samples = mixHits([...clicks, ...sounds], seconds);
    const peak = peakOf(samples);
    const master = peak > MIX_CEILING ? MIX_CEILING / peak : 1;
    if (master !== 1) for (let i = 0; i < samples.length; i++) samples[i] *= master;
    return { samples, seconds, master };
}

/**
 * What stands in the way of showing or playing an arrangement as it is, part by part, in words: a sound this version
 * has not got, or a lane that cannot show its part's music. None means every part can be heard and shown.
 */
export function partProblems(arr: Arrangement, style: LanesStyle = 'lanes'): { readonly part: string; readonly message: string }[] {
    const out: { part: string; message: string }[] = [];
    for (const p of arr.parts) {
        const known = p.music.kind === 'rhythm' ? instrumentFor(p.sound.voice) : pitchSoundFor(p.sound.voice);
        if (!known) out.push({ part: p.id, message: `There is no ${p.music.kind === 'rhythm' ? 'instrument' : 'sound'} called "${p.sound.voice.slice(0, 40)}" to play "${p.name}".` });
        const lane = laneOf(arr, p, style);
        if (lane.ok === false) out.push({ part: p.id, message: lane.why });
    }
    return out;
}
