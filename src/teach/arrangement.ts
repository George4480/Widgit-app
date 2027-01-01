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
// - `boardOf` is the same read the other way: a part's music as a board again, for the page it was made on to open. It
//   is a copy too, or the reason that page cannot have it: nothing is made up for what the page has no card or key for.
// - `laneOf` is what a part's lane shows: its cards, each on its own beat of the piece, its tune on the stave, or its
//   rhythm on one line, with what it is played on (asked for by the owner on 29 December 2026). A
//   part that has not come in yet shows nothing: waiting is not resting (the owner, 28 December 2026: a Shh on each of
//   those beats "conflates two different musical states"), and where it comes in is the arrangement's to say
//   (placementOf). A part that plays once and then shows rests has a rest on each beat that is left: they are not
//   events of its music, and are marked so. A part that has finished shows nothing more; on a stave with bars, the bar
//   it finished in is filled with rests first, as written music is, and nothing is written after that bar.
// - `soundOf` and `mixOf` are what is heard: each part on its own sound at its own level, on the piece's one beat. How
//   long the track runs and how far the piece is brought down to stay under 1 are the whole piece's, whatever is heard
//   of it: a part is as loud alone, and among all but one, as it is with every part playing. For a long piece that is a
//   slow device's work for seconds, so it can be done a step at a time, each different sound worked out once (`mixing`).
//
// Pure: no page, no audio context.

import { sha256Bytes, toHex } from '../assets/sha256';
import { LEVELS } from '../audio/levels';
import { SAMPLE_RATE, addHits, peakOf, samplesInto, type Hit, type Voice } from '../audio/synth';
import { beatsPerLine, type LanesStyle } from '../lanes/layout';
import {
    lengthOf, levelsOf, musicAsPlayed, ownBeats, passesOf, placedEvents, placementOf, scheduleOf, stateAt, timedEvents, validateArrangement, versionOf,
    type Arrangement, type Hear, type Part, type PartMusic, type PartState, type Placement, type Representation, type Tonal,
} from '../music/arrangement';
import { frequencyOf, isBrokenTune, isKey, midiOf, quarters, type PitchDefinition, type Tune } from '../music/pitch';
import { shapeOf, type RhythmDefinition } from '../music/rhythm';
import { lineNoteOf, saidOf, type DrawnRhythm, type LineNote } from '../notation/rhythm-line';
import { FREE, isBeatsPerBar, keyOfTune, pitchNameOf, staveKeyOf, tuneOf, type DrawnTune, type QuarterNote, type TuneNote } from '../notation/stave-board';
import { beatsOfBroken, writtenPitch } from '../notation/stave-broken';
import { resourceProblem, type BoardResource } from '../project/resources';
import { boardOnStave } from './board-stave';
import { FRUIT_CARDS } from './cards';
import { clickHits, tracksSeconds } from './compile';
import { instrumentFor } from './instruments';
import { REST_CARD, bellOf, saidCards, type LaneItem, type Lanes } from './lanes';
import { BELL_CARDS, noteKey } from './pitch-cards';
import { pitchSoundFor } from './pitch-sounds';
import { SECTION_NAMES, SECTION_OF, type Section } from './place';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES, NOTATION_RESOURCES, RESOURCE_SETS, SYLLABLE_RESOURCES, cardOfEvent, resourceSetFor, type ResourceSet } from './resource-sets';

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

/** Whether two values say the same, however each was put together. */
export const alike = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * A board's music, as its project keeps it, brought in as a part.
 *
 * The part's music is a copy of the board's, whole: its notes or sounds, their lengths and rests, its own tempo, bars
 * and tonic, each as it was. What they mean is said beside it. A tune written on the stave is written in bars, in a key.
 * A board of cards has no bars; its bells and hand signs are scale points and its tonic is where do sounds; its note
 * cards are written pitches with no do. A rhythm has no pitch, and is given none.
 *
 * It starts as it was made: heard on the board's own instrument or sound, at full level; shown as the board showed it,
 * but for a rhythm of syllables, which is written on one line with what plays it under it; coming in on the piece's
 * first beat and played once. Nothing repeats until a teacher says so.
 *
 * `id` names the part for good in its arrangement, and `name` is what its lane is called: the board's title if left out,
 * or as much of it as a part's name holds. `on` is when it is brought in, and `file` the name of the file it came from,
 * where those are to be kept.
 *
 * The part it gives is one a piece can hold (validateArrangement), or a PartError says why not: a board is whatever was
 * found in a file, and nothing of it is taken on trust.
 */
export function partOf(resource: BoardResource, as: { readonly id: string; readonly name?: string; readonly on?: string; readonly file?: string }): Part {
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
    const part: Part = {
        id: as.id,
        name: as.name ?? String(resource.definition.title).trim().slice(0, PART_NAME_MOST).trim(),
        music,
        from: {
            set: written ? 'stave' : resource.set, title: resource.definition.title, digest: digestOf(resource),
            ...(as.on !== undefined ? { on: as.on } : {}), ...(as.file !== undefined ? { file: as.file } : {}),
        },
        entry: { at: 0, whenShorter: 'once' },
        sound: { voice, volume: 100, muted: false, solo: false },
        shown,
    };
    // Checked as a piece of this one part, in the part's own tempo and time: what is wrong with it is wrong in any piece.
    const def = music.definition;
    const [wrong] = validateArrangement({
        version: versionOf({ parts: [part] }), id: 'piece', title: 'A piece', tempo: def.tempo, countIn: def.countIn, time: music.bars ? def.beatsPerBar : null, beat: true, parts: [part],
    });
    if (wrong) throw new PartError(`This board cannot be a part of a piece as it is: ${wrong.path.replace(/^parts\[0\]\.?/, '') || 'it'} ${wrong.message}`);
    // (A rhythm the line cannot write keeps the board's cards.)
    return resource.set === 'syllables' && music.kind === 'rhythm' && music.definition.events.every((e) => lineNoteOf(e) !== null) ? { ...part, shown: { as: 'line' } } : part;
}

/** The most characters a part's name holds (src/music/arrangement.ts): a board's title may be twice as long. */
const PART_NAME_MOST = 60;

/** A part's music as the board it was made on, for the page that makes such boards to open; or why that page cannot. */
export type PartBoard =
    | { readonly ok: true; readonly board: BoardResource }
    | { readonly ok: false; readonly why: string };

/** The cards (or, for a tune, the stave) of the page a part's board was made on; undefined where the piece does not say, or says one this version has not. */
const madeWith = ({ from }: Part): ResourceSet | undefined => (from === null ? undefined : resourceSetFor(from.set === 'stave' ? 'notation' : from.set));

/** The section whose Create page a part's board was made on; where the piece does not say, the one that makes music of its kind. */
export function madeIn(part: Part): Section {
    const set = madeWith(part);
    return set ? SECTION_OF[set.id] : part.music.kind === 'rhythm' ? 'rhythm' : part.music.bars ? 'notation' : 'pitch';
}

/**
 * A part's music as a board again: what `partOf` was given, read back out of the part, for the page it was made on to
 * open (`board.set` names the page).
 *
 * It is the part's own music, in its own key and at its own tempo, not as this piece plays it; on the sound the part has in the
 * piece; and, for a tune on the stave, with the colours and names its lane has there. The steady beat is not a part's,
 * so the board has it, as a new board does. Nothing is made up: where that page has no card for a note, no such key or
 * no such sound, or there is no such page, the reason is given instead.
 */
export function boardOf(part: Part): PartBoard {
    const cannot = (why: string): PartBoard => ({ ok: false, why });
    const { music, from, shown } = part;
    const written = from?.set === 'stave';
    // Each beat a page writes is one note, one rest or one of its cards; a saved board holds no more than that either.
    const whole = music.kind === 'pitch' && isBrokenTune(music.definition) ? null : music.definition as RhythmDefinition | PitchDefinition;
    if (whole === null) return cannot(`"${part.name}" has beats of several notes, which no page here can write yet.`);
    const set = madeWith(part);
    if (!set) return cannot(`It is not known which page "${part.name}" was made on.`);
    // The cards Notation had before its stave: written pitches, with no bars and no key. To open them on the stave
    // would be to give them both.
    if (set.id === 'notation' && !written) return cannot(`"${part.name}" was made from stave cards, which no page makes any more. Make it again on Notation's stave, or in Pitch with written note cards.`);

    const { voice } = part.sound;
    if (!(music.kind === 'rhythm' ? instrumentFor(voice) : pitchSoundFor(voice))) return cannot(`"${part.name}" is played on a sound this version does not have. Choose another for it first.`);
    const board: BoardResource = {
        id: 'board', kind: music.kind, set: set.id, definition: clone(whole),
        sound: { ...(music.kind === 'rhythm' ? { instrument: voice } : { sound: voice }), beat: true },
        ...(written ? { stave: shown.as === 'stave' ? { colours: shown.colours, names: shown.names } : { colours: false, names: true } } : {}),
    };
    // What that page can make: a part that came from it can always go back, but a piece's file may have been changed by hand.
    const page = SECTION_NAMES[SECTION_OF[set.id]];
    const unfit = (why: string): PartBoard => cannot(`${page} cannot open "${part.name}": ${why}.`);
    if (resourceProblem(board) !== null || music.bars !== written || (music.kind === 'pitch' && music.tonal !== (written ? 'key' : TONAL_OF_SET[set.id]))) return unfit('its music is not as that page makes it');
    if (music.kind === 'pitch') {
        if (written) return tuneOf(music.definition) === null ? unfit('its stave cannot write it') : { ok: true, board };
        if (!isKey(music.definition.tonic)) return unfit('it is in a key that page does not have');
    }
    if (music.definition.events.some((e) => cardOfEvent(set, e) === undefined)) return unfit(`it has no card for one of its ${music.kind === 'rhythm' ? 'rhythms' : 'notes'}`);
    return { ok: true, board };
}

// ---- What a part's lane shows ----

/** A card in a part's lane, on its beat of the piece. */
export interface PartItem extends LaneItem {
    /** The event of the part's music it shows. Null for a beat the part waits or rests through: no event of its music is there. */
    readonly event: { readonly id: string; readonly pass: number } | null;
}

/** What a part's lane shows: cards, each on its beat of the piece; its tune as the stave draws it; its rhythm on one line; or why it cannot be shown so. */
export type LaneContent =
    | { readonly ok: true; readonly as: 'cards'; readonly items: readonly PartItem[] }
    | { readonly ok: true; readonly as: 'stave'; readonly tune: DrawnTune }
    | { readonly ok: true; readonly as: 'line'; readonly rhythm: DrawnRhythm }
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
 * Each card with a pitch's name on it, without the name: the picture of the stave card of its pitch that shows the note
 * alone. A written note card is its pitch's name and nothing else, so the stave card stands in its place.
 */
const UNNAMED: ReadonlyMap<string, string> = new Map(Object.values(WRITTEN_CARDS).flatMap((cards) =>
    [...cards].map(([midi, card]): [string, string] => [card, `${WRITTEN_CARDS.notation.get(midi)!}-bare`])));

/** Whether a part's lane is do re mi: the bells, or the hand signs. */
export const inSolfa = ({ shown }: Pick<Part, 'shown'>): boolean => shown.as === 'cards' && Object.hasOwn(SCALE_CARDS, shown.set);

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
    // A card is a beat with one note, or one note held for a few: no set has cards for the notes inside a tune's beat.
    const def = m.definition;
    if (isBrokenTune(def)) return `"${part.name}" has beats of several notes, which no cards here can show. The stave can.`;
    // A tune's rhythm, said in syllables as the lanes of a tune say it: a held note is the longest cards that fit, tied.
    if (set === 'syllables') {
        for (const e of def.events) out.set(e.id, e.degree === null ? null : 'said');
        return out;
    }
    if (Object.hasOwn(SCALE_CARDS, set)) {
        if (m.tonal === 'written') return `"${part.name}" is written pitches, which have no do, so it has no ${set === 'pitch' ? 'bells' : 'hand signs'}.`;
        // A board of bells or hand signs: each note the card it was on the board, do and the high do as they were laid.
        // A tune written on the stave: each note its scale point in the tune's key, as the lanes of a tune show it
        // (bellOf), where the high do is the do an octave above another do the stave shows and every other do is do.
        const key = m.tonal === 'key' ? staveKeyOf(def.tonic) : undefined;
        if (m.tonal === 'key' && !key) return `The key "${part.name}" is written in is not one the stave here writes, so its scale points cannot be told.`;
        for (const e of def.events) {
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
        // Written pitches are where the tune sounds in this piece: with its tonic put somewhere else, they are other cards.
        const played = musicAsPlayed(part).definition as PitchDefinition;
        for (const e of def.events) {
            if (e.degree === null) { out.set(e.id, null); continue; }
            const card = WRITTEN_CARDS[set].get(midiOf(played, e)!);
            if (card === undefined) return `A note of "${part.name}" has no card among these: they are the pitches from middle C up to the C above, with no sharps or flats.`;
            out.set(e.id, card);
        }
        return out;
    }
    return `"${part.name}" is a tune, and these cards are not for a tune.`;
}

/**
 * What a part writes, once through (`once`), as it falls in the piece: from the beat it comes in on, each time it is
 * played, up to the piece's end, where the last note may be cut short.
 *
 * Resting to the end is written: a rest in each box, so the lane goes on to the end of the piece. Nothing is written
 * for the beats before it comes in, or after a part that plays once has finished. The stave itself fills an empty box
 * of a bar with a rest; a drawing of the piece writes those only among the part's own beats (placementOf, restsOf),
 * since waiting is not resting and neither is having finished.
 */
function writtenIn<N extends TuneNote>(arr: Arrangement, part: Part, once: readonly N[]): N[] {
    const end = lengthOf(arr), own = ownBeats(part), passes = passesOf(part);
    const notes: N[] = [];
    for (let pass = 0, from = part.entry.at; own > 0 && pass < passes && from < end; pass++, from += own) {
        for (const n of once) {
            const at = from + n.at;
            if (at >= end) break;
            const beats = Math.min(n.beats, end - at);
            notes.push({ ...n, at, beats, ...(n.quarters && beats < n.beats ? { quarters: quartersUpTo(n.quarters, 4 * beats) } : {}) });
        }
    }
    if (part.entry.whenShorter === 'silent') for (let b = part.entry.at + own; b < end; b++) notes.push({ at: b, beats: 1, step: null } as N);
    return notes;
}

/** The notes of broken beats that the piece ends `upTo` quarters of a beat into, the last held no longer than that. */
const quartersUpTo = (notes: readonly QuarterNote[], upTo: number): QuarterNote[] => notes.filter((q) => q.at < upTo).map((q) => ({ ...q, lasts: Math.min(q.lasts, upTo - q.at) }));

/** A part's rhythm as it is written on one line, where it falls in the piece: in the piece's bars, or with none where it has none. */
function lineOf(arr: Arrangement, part: Part): LaneContent {
    const m = part.music;
    if (m.kind !== 'rhythm') return no(`"${part.name}" is a tune: a line has no places for its pitches.`);
    const time = arr.time;
    if (time !== null && !isBeatsPerBar(time)) return no(`A line is written here in 2, 3 or 4 beats in a bar, and this piece has ${time}.`);
    const once: LineNote[] = [];
    let at = 0;
    for (const e of m.definition.events) {
        const note = lineNoteOf(e, at);
        if (!note) return no(`"${part.name}" has a beat that cannot be written on a line here: its sounds are not on the quarters or the thirds of the beat.`);
        once.push(note);
        at += e.beats;
    }
    return { ok: true, as: 'line', rhythm: { time: isBeatsPerBar(time) ? time : FREE, notes: writtenIn(arr, part, once) } };
}

/** A part's tune as the stave draws it, where it falls in the piece. */
function staveOf(arr: Arrangement, part: Part, shown: Extract<Representation, { as: 'stave' }>): LaneContent {
    // The stave writes pitches: the tune where it sounds in this piece, which is its own music's unless a teacher has
    // put its tonic somewhere else.
    const m = musicAsPlayed(part);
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
        if (isBrokenTune(m.definition)) return no(`"${part.name}" cannot be shown on the stave: it has beats of several notes, and no bars to write them in.`);
        const read = boardOnStave(m.definition, { keyed: m.tonal !== 'written', colours: shown.colours });
        if (read.ok === false) return no(`"${part.name}" cannot be shown on the stave. ${read.why}`);
        once = read.tune.notes;
        const time = arr.time;
        if (time === null) made = (notes) => ({ ...read.tune, names: shown.names, notes });
        else if (!isBeatsPerBar(time)) return no(`The stave here writes 2, 3 or 4 beats in a bar, and this piece has ${time}.`);
        else made = (notes) => ({ time, tonic: read.tune.key.tonic, colours: read.tune.colours, names: shown.names, notes });
    }
    return { ok: true, as: 'stave', tune: made(writtenIn(arr, part, once)) };
}

/** How a piece's lanes are laid out, for a piece with no bars: a layout of a video's pages, or how many beats one line of the drawing holds. */
export type PieceLine = LanesStyle | number;
const lineBeatsOf = (line: PieceLine): number => (typeof line === 'number' ? Math.max(1, line) : beatsPerLine(line, FREE));

/**
 * What a part's lane shows, where the part falls in the piece. `line` is how the lanes are laid out, for a piece with
 * no bars: a held note's syllables are cut where a line of the drawing ends, as the stave cuts the note there. A page of
 * a video has a line of eight beats; a timeline is one line as long as the piece, so nothing is cut on it. In a piece
 * with bars they are cut at its bar lines.
 *
 * As cards: a card for each event on the beat it starts, for the beats it lasts; a rest of its music a Shh on each of
 * its beats. After it, where it rests to the end, a Shh on each beat that is no event of its music (`event` is null).
 * Before the part comes in, and after a part that plays once has finished, nothing: neither is a rest.
 */
export function laneOf(arr: Arrangement, part: Part, line: PieceLine = 'lanes'): LaneContent {
    const shown = part.shown;
    if (shown.as === 'stave') return staveOf(arr, part, shown);
    if (shown.as === 'line') return lineOf(arr, part);
    const cut = arr.time ?? lineBeatsOf(line);
    const cards = cardsOfMusic(part, shown.set);
    if (typeof cards === 'string') return no(cards);
    const end = lengthOf(arr);
    const items: PartItem[] = [];
    const rest = (at: number, event: PartItem['event']): PartItem => ({ at, beats: 1, card: REST_CARD, tied: false, event });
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
 * it takes an arrangement of three parts shown in that order and no other; any other is told why. That drawing ties the
 * top lane's held cards together and marks each of the bottom lane's with its length, so the top lane is cards a held
 * sound is tied in (a rhythm's, or a tune's syllables) and the bottom lane cards that are each a note of some length
 * (bells, hand signs, note cards). The drawing's labels are still the sections' names: a part's own name on its lane is
 * the drawing's to learn.
 */
export function asThreeLanes(arr: Arrangement, style: LanesStyle = 'lanes'): { readonly ok: true; readonly tune: DrawnTune; readonly lanes: Lanes } | { readonly ok: false; readonly why: string } {
    const order = 'The lanes are drawn as cards that are tied when held, the stave, and cards that each say their length, one under another, so they show a piece of three parts in that order.';
    if (arr.parts.length !== 3) return { ok: false, why: order };
    const [top, middle, bottom] = arr.parts.map((p) => laneOf(arr, p, style));
    if (top.ok === false) return { ok: false, why: top.why };
    if (middle.ok === false) return { ok: false, why: middle.why };
    if (bottom.ok === false) return { ok: false, why: bottom.why };
    if (top.as !== 'cards' || middle.as !== 'stave' || bottom.as !== 'cards') return { ok: false, why: order };
    if (heldCards(arr.parts[0]) || !heldCards(arr.parts[2])) return { ok: false, why: order };
    return { ok: true, tune: middle.tune, lanes: { rhythm: top.items, bells: bottom.items, beats: lengthOf(arr) } };
}

/** Whether a part is shown as cards that are each a note of some length (bells, hand signs, note cards), and not as cards tied together when held. */
const heldCards = (part: Part): boolean => part.shown.as === 'cards' && resourceSetFor(part.shown.set)?.timing === 'held';

// ---- Playing a piece from a beat ----

/** What to play, and when each thing is heard, to play a piece from one of its beats. */
export interface Playing {
    /** The beat it is played from: -1 from before the first beat, in the count-in. */
    readonly from: number;
    /** Where in the piece the sound starts, in beats: 0 is the start of its first beat, and the count-in's beats are below it. Not always a whole beat (playOn). */
    readonly into: number;
    /**
     * The sound from there to the end of the track: a part of the mix itself, to be read and not written on, but where
     * something was already sounding there and nothing is playing for it to take over from: then a copy, in which that
     * comes in over a moment (RISE_SECONDS).
     */
    readonly samples: Float64Array;
    /**
     * Each click of the count-in from there on: which it is (from 1), and when it is heard, in seconds from the start
     * of `samples`. None from a beat of the piece. Picked up part of the way through a count, that count is the first,
     * and its time is before the start (below 0).
     */
    readonly counts: readonly { readonly count: number; readonly at: number }[];
    /** Each beat of the piece from `from` on, and when it begins: before the start (below 0) for a beat picked up part of the way through. */
    readonly beats: readonly { readonly beat: number; readonly at: number }[];
    /**
     * When the piece's last beat ends: what is heard after that is the last sounds ringing on. Not after the start (0
     * or below) where the piece is picked up in that ringing on.
     */
    readonly ends: number;
}

/**
 * How long what was already sounding takes to come in where a piece is picked up part of the way through a sound: a
 * hundredth of a second, too short to hear as a swell and long enough that the loudspeaker is not asked to jump.
 */
export const RISE_SECONDS = 0.01;

/**
 * The mix from one of its samples on, as it is heard when the piece is picked up there. A sound struck on that sample
 * or after it is as it is in the mix. A sound struck before it that is still sounding (a held note, a bell ringing on)
 * goes on from where it had got to, coming in from nothing over RISE_SECONDS: the middle of a wave is not where a
 * loudspeaker can start, and the note is not struck again to give it a start.
 */
function pickedUp(mix: Pick<Mix, 'samples' | 'carried'>, first: number): Float64Array {
    const rest = mix.samples.subarray(first);
    const rise = Math.min(rest.length, Math.round(RISE_SECONDS * SAMPLE_RATE));
    if (first === 0 || rise === 0 || !mix.carried) return rest;
    const carried = mix.carried(first, rise);
    if (carried.every((v) => v === 0)) return rest;
    const out = rest.slice();
    for (let i = 0; i < rise; i++) out[i] -= carried[i] * (1 - i / rise);
    return out;
}

/**
 * A mix of the piece (mixerOf) as it is heard from `at` beats into the piece: 0 is the start of its first beat, the
 * count-in's beats are below it, and it need not be a whole beat. Nothing is struck again: a sound that began before
 * `at` goes on from where it had got to (pickedUp), and the beat `at` falls in is not begun again. So a change made
 * while the piece plays can be heard from where the sound is, with the pulse unbroken.
 *
 * Every time is worked out from the whole beats before it, as the mix's own are. `at` is kept within the track: no
 * earlier than the count-in's first beat, and no later than the end of the last sound ringing on. Any place in the
 * last beat is a place like any other, and after it the piece's beats are over: the last one is still the beat it is
 * in, and only the ringing on is left to hear.
 *
 * With `takesOver` the sound is for a player that brings it in as the sound before it gives way (Player.play, with a
 * place to take over at): the two together are one sound's worth, so nothing is made to come in here.
 */
export function playOn(arr: Arrangement, mix: Pick<Mix, 'samples' | 'carried'>, at: number, takesOver = false): Playing {
    const length = lengthOf(arr);
    const beatSeconds = 60 / arr.tempo;
    const trackBeats = mix.samples.length / SAMPLE_RATE / beatSeconds - arr.countIn;
    const into = Math.min(Math.max(Number.isFinite(at) ? at : -arr.countIn, -arr.countIn), Math.max(trackBeats, length - 1));
    const first = Math.min(mix.samples.length, Math.round((arr.countIn + into) * beatSeconds * SAMPLE_RATE));
    const zero = first / SAMPLE_RATE;
    const when = (wholeBeats: number): number => wholeBeats * beatSeconds - zero;
    // The beat it is in: below 0 in the count-in, where -1 is the count-in's last beat; the last beat, once that is over.
    const reached = Math.min(Math.floor(into), length - 1);
    const from = Math.max(reached, 0);
    return {
        from: reached < 0 ? -1 : reached,
        into,
        samples: takesOver ? mix.samples.subarray(first) : pickedUp(mix, first),
        counts: Array.from({ length: Math.max(-reached, 0) }, (_, i) => ({ count: arr.countIn + reached + i + 1, at: when(arr.countIn + reached + i) })),
        beats: Array.from({ length: length - from }, (_, i) => ({ beat: from + i, at: when(arr.countIn + from + i) })),
        ends: when(arr.countIn + length),
    };
}

/**
 * A mix of the piece as it is played from beat `from`: from before the first beat (-1) the count-in is heard first;
 * from a beat of the piece, the sound starts at that beat with no count-in, and a note struck before it that is still
 * sounding goes on sounding (playOn).
 */
export function playFrom(arr: Arrangement, mix: Pick<Mix, 'samples' | 'carried'>, from: number): Playing {
    const start = Number.isInteger(from) && from >= 0 ? Math.min(from, lengthOf(arr) - 1) : -1;
    return { ...playOn(arr, mix, start < 0 ? -arr.countIn : start), from: start };
}

// ---- The lanes of a piece, for any parts in any order ----

/** A part's lane, as the lanes of a piece draw it (src/lanes/draw.ts, drawParts). */
export interface PartLane {
    /** The part's id and name. */
    readonly id: string;
    readonly name: string;
    /** The section its lane is of, for its label's picture: its cards' own, and Notation's for the stave. Null for cards this version does not know. */
    readonly section: Section | null;
    /**
     * The first of the cards it is shown with, as its lane shows them, for the picture on its head: syllables and fruit
     * characters, both Rhythm's, are told apart by it. A rhythm on one line has the card of one crotchet: Rhythm's own
     * picture is a drum, and beside "Clap" or "Shaker" under the line it would name another thing to pick up. Null for
     * the stave, and for cards this version does not know.
     */
    readonly card: string | null;
    /**
     * What it shows. Cards on their beats: `lengths` where each is a note that says how long it is (bells, hand signs and
     * note cards, which are held), `ties` where a held sound is cards tied together (a rhythm's, and a tune's syllables).
     * Or its tune as the stave draws it. Or its rhythm on one line, with what `plays` it to write under it ('' where this
     * version has not got its sound). Or null, where it cannot be shown so, and `why`.
     */
    readonly content:
        | { readonly as: 'cards'; readonly items: readonly PartItem[]; readonly lengths: boolean; readonly ties: boolean }
        | { readonly as: 'stave'; readonly tune: DrawnTune }
        | { readonly as: 'line'; readonly rhythm: DrawnRhythm; readonly plays: string }
        | null;
    readonly why?: string;
    /** What its lane shows in the place of the cards it is set to, and why, where the piece has them shown another way. */
    readonly instead?: string;
    /** That it is shown without the pitch names it would have, and why, where that is all that is changed. */
    readonly nameless?: string;
    /**
     * How far its lane reaches, in beats of the piece: to the end of what it shows. A stave written in bars is drawn to
     * the end of its last bar, the rests that fill it included, as written music is.
     */
    readonly beats: number;
    /** Where the part lies in the piece: the beat it comes in on, the beat after its last, and each beat it starts again on. */
    readonly placement: Placement;
}

/** The lanes of a piece: one for each part, in the parts' order, on the piece's own beats. */
export interface PieceLanes {
    /** Beats in a bar, or null for a piece with no bars. */
    readonly time: number | null;
    /** How many beats the piece lasts. */
    readonly beats: number;
    readonly lanes: readonly PartLane[];
}

/** The section a part's lane is of: its cards' own; Notation's for the stave, and Rhythm's for a rhythm on a line. */
function sectionOf(shown: Representation): Section | null {
    if (shown.as === 'stave') return 'notation';
    if (shown.as === 'line') return 'rhythm';
    const set = resourceSetFor(shown.set);
    return set ? SECTION_OF[set.id] : null;
}

/** The end of what is said of a lane whose pitch names are left off (see lanesOfPiece). */
const NO_NAMES = 'with no pitch names, because the piece has do re mi in it.';

/**
 * The lanes of a piece, for any parts in any order: what each part's lane shows (laneOf), with what the drawing needs to
 * know of it. A part that cannot be shown as it is set keeps its lane, empty, and says why. Nothing here is a tune's
 * three lanes, and nothing here has three of anything.
 */
export function lanesOfPiece(arr: Arrangement, line: PieceLine = 'lanes'): PieceLanes {
    const end = lengthOf(arr);
    // No pitch is named over do re mi. Where a lane is the bells or the hand signs, a pitch's name on any other lane would
    // stand straight over one of them and be read as what it is, and do is the first note of a key, whichever key that is.
    // So a stave has no names under its notes, a stave card shows its note alone, and a written note card is shown as the
    // stave card of its pitch. Each part keeps its own choice, which a piece with no such lane shows, and its settings say
    // what is shown for it here.
    const solfa = arr.parts.some(inSolfa);
    const lanes = arr.parts.map((part): PartLane => {
        const cards = part.shown.as === 'cards' ? part.shown.set : null;
        const unnamed = solfa && cards !== null && Object.hasOwn(WRITTEN_CARDS, cards);
        const set = unnamed ? NOTATION_RESOURCES : cards === null ? undefined : resourceSetFor(cards);
        const first = part.shown.as === 'line' ? SYLLABLE_RESOURCES.cards[0].id : set?.cards[0].id;
        const base = {
            id: part.id, name: part.name, section: sectionOf(part.shown), placement: placementOf(arr, part),
            card: first === undefined ? null : unnamed ? UNNAMED.get(first)! : first,
            ...(!unnamed ? {} : cards === NOTATION_RESOURCES.id ? { nameless: `Shown ${NO_NAMES}` } : { instead: `Shown on the stave, ${NO_NAMES}` }),
        };
        const lane = laneOf(arr, part, line);
        if (lane.ok === false) return { ...base, content: null, why: lane.why, beats: 0 };
        if (lane.as === 'cards') {
            const items = unnamed ? lane.items.map((i) => ({ ...i, card: UNNAMED.get(i.card) ?? i.card })) : lane.items;
            const last = items[items.length - 1];
            const held = set?.timing === 'held';
            // A held card says how long it is in the corner its set's pictures leave free, as Create's own video writes it.
            const corner = set?.badge === 'top-right' ? { corner: 'top-right' as const } : {};
            return { ...base, content: { as: 'cards', items, lengths: held, ties: !held, ...corner }, beats: last ? last.at + last.beats : 0 };
        }
        // The stave goes on to the end of the piece where the part does (one that repeats to it, or rests to it), and
        // to the end of the part's own music where it plays once or a set number of times; in bars, its lines go on to
        // the end of that bar, with nothing written after the part's last beat (the drawing leaves the stave's own
        // rests out there: restsOf). So does a rhythm's one line.
        const upTo = base.placement.to;
        const time = lane.as === 'stave' ? lane.tune.time : lane.rhythm.time;
        const beats = time === FREE ? upTo : Math.ceil(upTo / time) * time;
        if (lane.as === 'line') return { ...base, content: { as: lane.as, rhythm: lane.rhythm, plays: instrumentFor(part.sound.voice)?.name ?? '' }, beats };
        const nameless = solfa && lane.tune.names;
        return { ...base, ...(nameless ? { nameless: `Shown ${NO_NAMES}` } : {}), content: { as: lane.as, tune: nameless ? { ...lane.tune, names: false } : lane.tune }, beats };
    });
    return { time: arr.time, beats: end, lanes };
}

/** What a part is doing on a beat as a frame shows it: after the piece's last beat, that beat is still the one shown. */
export const stateShown = (arr: Arrangement, part: Part, beat: number): PartState => stateAt(arr, part, Math.min(beat, lengthOf(arr) - 1));

/** The name of every card there is, by its id, as its set names it; the rest is "Shh" in every set. */
const CARD_NAMES: ReadonlyMap<string, string> = new Map([
    ...RESOURCE_SETS.flatMap((set) => set.cards.map((c): [string, string] => [c.id, c.name])),
    [REST_CARD, BELL_CARDS.cards.rest.name],
]);

/**
 * What a part is doing on a beat of the piece, in words, as its lane shows it: the card or the note on that beat (and
 * how long it is held, where it is held), or that it waits, rests or has finished. For a list beside the lanes, and for
 * anyone who cannot see them.
 */
export function partAt(arr: Arrangement, part: Part, beat: number, line: PieceLine = 'lanes'): { readonly state: PartState; readonly words: string } {
    const state = stateShown(arr, part, beat);
    if (beat < 0) return { state, words: part.entry.at === 0 ? 'starts on beat 1' : `comes in on beat ${part.entry.at + 1}` };
    if (state === 'waiting') return { state, words: `waits to come in on beat ${part.entry.at + 1}` };
    if (state === 'ended') return { state, words: 'has finished' };
    if (state === 'resting') return { state, words: 'rests to the end' };
    const lane = laneOf(arr, part, line);
    if (lane.ok === false) return { state, words: 'is playing' };
    const at = Math.min(beat, lengthOf(arr) - 1);
    const held = (from: number, beats: number): string => (beats > 1 ? `, held ${beats} beats (beat ${at - from + 1} of ${beats})` : '');
    if (lane.as === 'cards') {
        const item = lane.items.find((i) => i.at <= at && at < i.at + i.beats);
        if (!item) return { state, words: 'is playing' };
        if (item.card === REST_CARD) return { state, words: 'a rest' };
        return { state, words: `${CARD_NAMES.get(item.card) ?? item.card}${item.tied ? ' (tied on)' : ''}${held(item.at, item.beats)}` };
    }
    if (lane.as === 'line') {
        const note = lane.rhythm.notes.find((n) => n.at <= at && at < n.at + n.beats);
        if (!note || note.step === null) return { state, words: 'a rest' };
        // One held over a bar line is written as two notes tied: it is said as the one sound it is.
        return { state, words: note.broken ? saidOf(note.broken) : `${note.beats === 1 ? 'a crotchet' : 'a sound'}${held(note.at, note.beats)}` };
    }
    const note = lane.tune.notes.find((n) => n.at <= at && at < n.at + n.beats);
    if (!note || note.step === null) return { state, words: 'a rest' };
    if (note.quarters) {
        // Each note of the beat in turn, and what is silent in it: "G (held on), G, E".
        const { pieces } = beatsOfBroken(note)[at - note.at];
        return { state, words: pieces.map((p) => (p.note ? `${writtenPitch(p.note.step, p.note.alteration)}${p.held ? ' (held on)' : ''}` : 'a rest')).join(', ') };
    }
    return { state, words: `${pitchNameOf(note.step, keyOfTune(lane.tune))}${held(note.at, note.beats)}` };
}

// ---- What is heard ----

/** Quiet after the last note has finished ringing, as a tune's tracks leave (compile-pitch.ts). */
const RING_OUT_SECONDS = 0.1;

/**
 * The different sounds a piece is made of: each voice by what it is (an instrument's variants; a pitch on a sound and,
 * where that sound lasts as long as its note is held, how long that is), and the samples worked out for it. They are kept
 * for the piece as it is next (mixing): after a change only what is new to it has to be worked out.
 */
export interface Sounds {
    readonly voices: ReadonlyMap<string, readonly Voice[]>;
    readonly made: ReadonlyMap<Voice, Float64Array>;
}

/**
 * What a piece is made of in sound, whatever is heard of it: the beat's clicks, each part's own sounds at its full
 * level (null for a part whose sound this version has not got), and how long its track runs.
 *
 * A rhythm is struck on each of its sounds, its instrument's variants taking turns through the part as they do through
 * a board. A tune's note sounds at the pitch its own music gives it, in its own key (or from the tonic a teacher has
 * put it on for this piece), for as long as it is held. Every
 * sound is where the piece's one tempo puts it (timedEvents). A sound that is the same sound (an instrument's variant;
 * a pitch on the same sound, held as long where that is heard) is one voice however many times and in however many parts
 * it is struck, so it is worked out once when the piece is mixed; and it is the voice `was` has, where that has it.
 */
function wholeSound(arr: Arrangement, was?: Sounds): { clicks: Hit[]; parts: Map<string, Hit[] | null>; seconds: number; voices: Sounds['voices'] } {
    const sched = scheduleOf(arr);
    const voices = new Map<string, readonly Voice[]>();
    const named = (name: string, make: () => readonly Voice[]): readonly Voice[] => {
        let own = voices.get(name);
        if (!own) { own = was?.voices.get(name) ?? make(); voices.set(name, own); }
        return own;
    };
    const parts = new Map<string, Hit[] | null>();
    let lastRing = 0;
    for (const part of arr.parts) {
        const timed = timedEvents(arr, part);
        const hits: Hit[] = [];
        if (part.music.kind === 'rhythm') {
            const instrument = instrumentFor(part.sound.voice);
            if (!instrument) { parts.set(part.id, null); continue; }
            const variants = named(instrument.id, () => instrument.voices());
            let n = 0;
            for (const e of timed) for (const at of e.sounds) hits.push({ at, voice: variants[n++ % variants.length], gain: LEVELS.clap });
        } else {
            const sound = pitchSoundFor(part.sound.voice);
            if (!sound) { parts.set(part.id, null); continue; }
            // Where the tune sounds in this piece: its own music's tonic, unless a teacher has put it somewhere else.
            const played = musicAsPlayed(part).definition as Tune, beatSeconds = 60 / arr.tempo;
            // How long a note is held is worked out from its beats, and not from when it starts and ends: those are rounded,
            // and two notes as long as each other would come out apart in the last place, and be two sounds to work out.
            const strike = (at: number, hz: number, beats: number) => {
                const held = beats * beatSeconds;
                const [voice] = named(`${sound.id} ${hz}${sound.sustains ? ` ${held}` : ''}`, () => [sound.voice(hz, held)]);
                hits.push({ at, voice, gain: LEVELS.bellOverBeat });
            };
            for (const e of timed) {
                // A broken beat is each of its notes, for as long as that one lasts.
                if (e.notes) { e.notes.forEach((n, i) => strike(e.sounds[i], frequencyOf(played, n)!, quarters(n.lasts) / 4)); continue; }
                const hz = frequencyOf(played, e);
                if (hz !== null) strike(e.sounds[0], hz, e.beats);
            }
        }
        for (const h of hits) lastRing = Math.max(lastRing, h.at + h.voice.length + RING_OUT_SECONDS);
        parts.set(part.id, hits);
    }
    return { clicks: clickHits(sched), parts, seconds: Math.max(tracksSeconds(sched), lastRing), voices };
}

const noVoice = (part: Part): PartError => new PartError(`There is no ${part.music.kind === 'rhythm' ? 'instrument' : 'sound'} called "${part.sound.voice.slice(0, 40)}" to play "${part.name}".`);

/**
 * The sounds that are heard, of the whole piece's: the count-in; the beat under the parts, where the piece has it on;
 * and each part that is heard, at its level. The count-in is heard whether or not the beat under the parts is: it is
 * what brings everyone in, and a piece that wants none has a count-in of no beats.
 */
function heardOf(arr: Arrangement, whole: ReturnType<typeof wholeSound>, hear: Hear): { clicks: Hit[]; sounds: Hit[] } {
    const levels = levelsOf(arr, hear);
    const sounds: Hit[] = [];
    for (const part of arr.parts) {
        const level = levels.get(part.id) ?? 0;
        if (level === 0) continue;
        const hits = whole.parts.get(part.id);
        if (!hits) throw noVoice(part);
        for (const h of hits) sounds.push({ at: h.at, voice: h.voice, gain: h.gain * level });
    }
    // The clicks are one for each beat in order, the count-in's first (scheduleOf).
    return { clicks: arr.beat ? whole.clicks : whole.clicks.slice(0, arr.countIn), sounds };
}

/**
 * The piece's sounds: the count-in, the beat under the parts (where the piece has it on), and each part that is heard,
 * on its own instrument or pitched sound, at its own level.
 *
 * `hear` chooses what is heard over what the parts say of themselves (levelsOf): one part alone, or all but one. A part
 * sounds the same alone as it does among the others, and the track is as long whatever is heard of it: to the end of
 * the piece and of its last sound, of every part's, so the resources made for each group from one piece are one length.
 * A part that is heard and whose sound this version has not got is a PartError; one that is not heard is passed over.
 */
export function soundOf(arr: Arrangement, hear: Hear = null): { clicks: Hit[]; sounds: Hit[]; seconds: number } {
    const whole = wholeSound(arr);
    return { ...heardOf(arr, whole, hear), seconds: whole.seconds };
}

/** The loudest a mix is let be: under 1, with a little room. */
export const MIX_CEILING = 0.98;

/** The number that brings samples down to the ceiling where they pass it, and 1 where they do not. */
export const roomFor = (peak: number): number => (peak > MIX_CEILING ? MIX_CEILING / peak : 1);

/**
 * How near the ceiling counts as at it. `master` is the ceiling over the whole piece's peak, and that peak times
 * `master` is the ceiling only as nearly as two rounded numbers multiply: a part in a billion over is the ceiling.
 */
const AT_CEILING = 1e-9;

/** A piece mixed: the samples, and the two numbers they were brought down by. */
export interface Mix {
    readonly samples: Float64Array;
    /** How long the track runs, in seconds: the whole piece's, whatever is heard of it. */
    readonly seconds: number;
    /**
     * The one number the piece is brought down by: 1 where it needs none. It is the whole piece's, with the beat and every
     * part at its full level, so it is the same whatever is muted, marked solo, turned down or chosen to be heard.
     */
    readonly master: number;
    /**
     * A second number, for this mix alone: 1, but where what is heard would still pass the ceiling under `master`. That
     * is where sounds that quieten each other in the whole piece are heard without one another: two hand drums and two
     * xylophones are a little louder with the beat's clicks left out than with them in. It is here so that nothing is
     * ever clipped; such a mix is at the ceiling, a little quieter than `master` alone would make it, and says so.
     */
    readonly held: number;
    /**
     * What is still sounding at sample `first` of the sounds that began before it: `count` samples of them from there,
     * as they are in `samples`. It is what goes on, and is not struck again, where the piece is picked up there (playOn).
     */
    readonly carried: (first: number, count: number) => Float64Array;
}

/** A piece ready to be mixed: for the whole ensemble, for one part alone, for all but one. */
export interface Mixer {
    readonly seconds: number;
    readonly master: number;
    mix(hear?: Hear): Mix;
    /** The same mix, a step at a time (mixing). */
    adding(hear: Hear): Generator<unknown, Mix, void>;
    /** The sounds it is made of, for the piece as it is next. */
    readonly sounds: Sounds;
}

/** How far the making of a mixer has got: the sounds there are so far, and how much of the work is done, from 0 to 1. */
export interface Mixing {
    readonly sounds: Sounds;
    readonly share: number;
}

/**
 * How much is done in one step: so many samples of a sound worked out, half a second of it. That takes a computer a few
 * thousandths of a second, and a slow device a few hundredths.
 */
const STEP = 22050;
/** How many samples are added up in the time that one takes to be worked out. */
const ADDED_FOR_ONE = 60;

/** Add hits up as `addHits` does, a step at a time. It gives what each step came to, as so many samples worked out. */
function* addingHits(out: Float64Array, hits: readonly Hit[], made: Map<Voice, Float64Array>): Generator<number, void, void> {
    let since = 0;
    for (const hit of hits) {
        addHits(out, [hit], made);
        since += made.get(hit.voice)!.length / ADDED_FOR_ONE;
        if (since >= STEP) { yield since; since = 0; }
    }
}

/** What the steps come to, all of them done at once. */
function atOnce<T>(steps: Generator<unknown, T, void>): T {
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
    }
}

/**
 * A piece ready to be mixed more than once: for the whole ensemble, for one part alone, for all but one. What does not
 * depend on what is heard is worked out once: every sound of the piece, how long its track runs, and `master`.
 *
 * It is made a step at a time. The whole of a long piece takes a slow device seconds, and a page can do the steps one by
 * one, and answer what is pressed in between (src/ensemble/ahead.ts). What `was`, the sounds of the piece as it was
 * before a change, has already is not worked out again.
 *
 * A board's levels are chosen so that one tune over the beat stays under 1 (src/audio/levels.ts); several parts at once
 * can pass it. `master` brings the whole piece under the ceiling together, so nothing is clipped and the parts keep
 * their balance, and it is one number for the piece: muting a part, or hearing it alone, does not make another louder
 * or quieter. Where the piece does not pass the ceiling nothing is changed (`master` is 1), and a part heard alone with
 * the beat is its own board's track.
 */
export function* mixing(arr: Arrangement, was?: Sounds): Generator<Mixing, Mixer, void> {
    const whole = wholeSound(arr, was);
    const frames = Math.round(whole.seconds * SAMPLE_RATE);
    const every = [...whole.clicks, ...arr.parts.flatMap((part) => whole.parts.get(part.id) ?? [])];
    const made = new Map<Voice, Float64Array>();
    const sounds: Sounds = { voices: whole.voices, made };
    const fresh: Voice[] = [];
    for (const voice of new Set(every.map((hit) => hit.voice))) {
        const had = was?.made.get(voice);
        if (had) made.set(voice, had); else fresh.push(voice);
    }
    // All there is to do, in samples worked out. What is struck is added up twice: here, and for the mix that is to come.
    const seconds = (voices: readonly Voice[]): number => voices.reduce((n, voice) => n + voice.length, 0);
    const all = (seconds(fresh) + (2 * seconds(every.map((hit) => hit.voice))) / ADDED_FOR_ONE) * SAMPLE_RATE;
    let done = 0;
    yield { sounds, share: 0 };
    for (const voice of fresh) {
        const own = new Float64Array(Math.ceil(voice.length * SAMPLE_RATE));
        for (let from = 0; from < own.length; from += STEP) {
            samplesInto(own, voice, from, from + STEP);
            done += Math.min(STEP, own.length - from);
            yield { sounds, share: done / all };
        }
        made.set(voice, own);
    }
    // The whole piece as loud as it can be: the beat, and every part this version can play at its full level.
    const full = new Float64Array(frames);
    for (const more of addingHits(full, every, made)) yield { sounds, share: (done += more) / all };
    const master = roomFor(peakOf(full));
    function* adding(hear: Hear): Generator<unknown, Mix, void> {
        const { clicks, sounds: heard } = heardOf(arr, whole, hear);
        const mixed = new Float64Array(frames);
        yield* addingHits(mixed, [...clicks, ...heard], made);
        const peak = peakOf(mixed) * master;
        yield;
        const held = peak > MIX_CEILING * (1 + AT_CEILING) ? MIX_CEILING / peak : 1;
        const by = master * held;
        if (by !== 1) for (let i = 0; i < mixed.length; i++) mixed[i] *= by;
        const carried = (first: number, count: number): Float64Array => {
            const out = new Float64Array(count);
            for (const hits of [clicks, heard]) {
                for (const hit of hits) {
                    // Each hit is on the sample nearest its time, as it was added (addHits).
                    const start = Math.round(hit.at * SAMPLE_RATE);
                    const own = made.get(hit.voice);
                    if (!own || start >= first || start + own.length <= first) continue;
                    const gain = hit.gain * by;
                    for (let i = 0, j = first - start; i < count && j < own.length; i++, j++) out[i] += gain * own[j];
                }
            }
            return out;
        };
        return { samples: mixed, seconds: whole.seconds, master, held, carried };
    }
    return { seconds: whole.seconds, master, sounds, adding, mix: (hear = null) => atOnce(adding(hear)) };
}

/** A piece ready to be mixed, all its steps done at once (mixing). */
export const mixerOf = (arr: Arrangement, was?: Sounds): Mixer => atOnce(mixing(arr, was));

/** The piece as samples, with what is heard chosen (mixerOf, for one mix). */
export const mixOf = (arr: Arrangement, hear: Hear = null): Mix => mixerOf(arr).mix(hear);

/** Something that stands in the way of a part being heard (its sound) or shown (its lane), in words. */
export interface PartProblem {
    readonly part: string;
    readonly of: 'sound' | 'lane';
    readonly message: string;
}

/**
 * What stands in the way of showing or playing an arrangement as it is, part by part, in words: a sound this version
 * has not got, or a lane that cannot show its part's music. None means every part can be heard and shown.
 */
export function partProblems(arr: Arrangement, style: LanesStyle = 'lanes'): PartProblem[] {
    const out: PartProblem[] = [];
    for (const p of arr.parts) {
        const known = p.music.kind === 'rhythm' ? instrumentFor(p.sound.voice) : pitchSoundFor(p.sound.voice);
        if (!known) out.push({ part: p.id, of: 'sound', message: noVoice(p).message });
        const lane = laneOf(arr, p, style);
        if (lane.ok === false) out.push({ part: p.id, of: 'lane', message: lane.why });
    }
    return out;
}
