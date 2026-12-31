// Timing a board made from cards. The teacher lays an area's cards out on blank pages (src/workspace/make-board.ts).
// A Rhythm card lasts one beat and says how that beat is divided (src/teach/resource-sets.ts); a held card is held for
// the number of beats the teacher chose for it and sounds as a bell: a Pitch card (a bell or a hand sign) is a scale
// point, heard where the key the teacher chose puts it, and a Notation card (a stave card or a pitch card) is a fixed
// pitch, heard at that pitch. Either way,
// given a tempo there is nothing to tap: the order is the reading order of the page, the times follow from the tempo, and
// the two tracks are made in the browser as the Rhythm sets' were.
//
// What it makes is a See Song project through the same `buildModel` and `serialize` that Save uses, with the teacher's own
// pages and tiles kept as they are laid out and a step, with its own timing, for each card in reading order, plus the
// Backing track (the clicks) and the Full track (the clicks and the instrument on every syllable). A tile that is not
// one of the area's cards (a picture the teacher added) is kept on its page and left out of the timing.
//
// A video already made is made again another way, from the music it holds (compile-again.ts).
// Pure: no page, no audio context.
//
// What it uses of src/project it takes from the file that has it and not from that folder's index, as compile.ts,
// compile-stave.ts and board-lanes.ts do: the Ensemble page uses this one, and with the index it would fetch the readers of
// saved projects before it starts (page.ts there, `boardReader`).

import { sha256Bytes, toHex } from '../assets/sha256';
import { LEVELS } from '../audio/levels';
import { type Hit, mixHits, SAMPLE_RATE } from '../audio/synth';
import { encodeWav } from '../audio/wav.mjs';
import { FIRST_GRID, withGrid, type BoardKept } from '../geometry/board-grid';
import { parsePitch, scalePointOf, toRhythm, type PitchDefinition } from '../music/pitch';
import { parseRhythm, RHYTHM_LIMITS, schedule, type RhythmDefinition, type Schedule } from '../music/rhythm';
import { defaultGrid, defaultScaffold, defaultStyle } from '../project/defaults';
import { buildModel, type ProjectDraft } from '../project/draft';
import type { SaveFile } from '../project/file';
import type { AssetRecord } from '../project/model';
import type { BoardResource, ResourceSound } from '../project/resources';
import { serialize } from '../project/serialize';
import { boardInLanes, lanesStart } from './board-lanes';
import { clickHits, GENERATED_AT, tracksSeconds } from './compile';
import { instrumentFor } from './instruments';
import { pitchHitsOf } from './compile-pitch';
import { DEFAULT_PITCH_SOUND, pitchSoundFor } from './pitch-sounds';
import { readingOrder } from './reading-order';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES } from './resource-sets';

export interface BoardTile {
    readonly x: number; readonly y: number; readonly width: number; readonly height: number;
    /** The picture as a data URL. */
    readonly picture: string;
    /** The card it is, if it is one of the area's cards. */
    readonly card?: string;
    /** Pitch cards: how many beats the note is held. */
    readonly beats?: number;
}
export interface BoardPage { readonly width: number; readonly height: number; readonly tiles: readonly BoardTile[] }
/** A page's tiles as far as their music goes: where each is, and which card. */
export interface CardsPage { readonly tiles: readonly Pick<BoardTile, 'x' | 'y' | 'width' | 'height' | 'card' | 'beats'>[] }

export interface BoardInput {
    readonly title: string;
    /** Which area's cards the board is made of; Rhythm if left out. */
    readonly area?: 'rhythm' | 'pitch';
    readonly pages: readonly BoardPage[];
    /** Beats a minute. */
    readonly tempo: number;
    /** An id from src/teach/instruments.ts (Rhythm; a Pitch board uses `sound` and ignores it). */
    readonly instrument?: string;
    /** An id from src/teach/pitch-sounds.ts (Pitch; a Bell if left out). */
    readonly sound?: string;
    /**
     * A board of Pitch cards (bells or hand signs): the key, as the MIDI note do sounds on (C, 60, if left out). A board of
     * Notation cards is heard at the pitches written, so it takes no key.
     */
    readonly tonic?: number;
    /** Whether the Full track has the steady beat under the sounds (it does if left out). The Backing track is the beat either way. */
    readonly beat?: boolean;
    /** The grid the board is on, kept with its video so that the board comes back on it; the first one if left out. */
    readonly grid?: BoardKept;
    /** Beats of clicks before the first card; 4 if left out. */
    readonly countIn?: number;
    /** The cards the board is made from (a resource set's id), recorded with its music; the area's name if left out. */
    readonly set?: string;
    readonly date?: string;
}

/** How a board's cards are played: what the Audio panel chooses, and the cards it chooses it for. */
export type Played = Pick<BoardInput, 'title' | 'area' | 'set' | 'tempo' | 'instrument' | 'sound' | 'tonic' | 'beat' | 'countIn'>;

export class BoardError extends Error {
    constructor(message: string) { super(message); this.name = 'BoardError'; }
}

/** A made project, and its two tracks. */
export interface CompiledAudio {
    readonly project: SaveFile;
    readonly full: Uint8Array;
    readonly backing: Uint8Array;
    readonly fileNames: { readonly full: string; readonly backing: string };
    readonly seconds: number;
}

export interface CompiledBoard extends CompiledAudio {
    /** How many cards were timed, and how many tiles were left out because they are not cards. */
    readonly timed: number;
    readonly skipped: number;
    /**
     * Whether See Song's lanes can show the board, and where they cannot show a board of bells, why not (boardInLanes).
     * A video starts in the lanes where they can.
     */
    readonly lanes: { readonly ok: boolean; readonly why: string };
}

// The order a page's tiles are read in (rows from the top, each from the left) is a file of its own, so that the
// app's page can ask it without fetching this one.
export { readingOrder };

const assetId = (bytes: Uint8Array): string => `sha256:${toHex(sha256Bytes(bytes))}`;

/** What a board's two tracks are called: by this a saved video is known to be timed to the tracks made for it. */
export const TRACK_NAMES = { full: 'my-board-full.wav', backing: 'my-board-backing.wav' } as const;

/** Middle C as a MIDI note: do of C major. */
const C_MAJOR = 60;
/** How loud an instrument's sound is on a rhythm board: a clap's level in the app's one table (src/audio/levels.ts). */
const HIT_GAIN = LEVELS.clap;

/** What is said of a board that has pictures and none that sounds; and of one from a file, which may have been made on another page. */
export const NO_CARD = 'None of the pictures on this board is a card this page can play. Add a card first.';
export const NO_CARD_OPENED = 'None of the pictures on this board is a card this page can play. Add a card first, or open the board on the page it was made on.';

/** What `make` makes. Why it cannot be is said as a BoardError. */
function orSay<T>(make: () => T): T {
    try { return make(); } catch (e) { throw new BoardError((e as Error).message); }
}

/** What a rhythm or a tune is played with, as a project keeps it: a sound that is not known is a bell; an instrument that is not is refused. */
export function soundOf(kind: BoardResource['kind'], { instrument, sound, beat }: Pick<Played, 'instrument' | 'sound' | 'beat'>): ResourceSound {
    if (kind === 'pitch') return { sound: pitchSoundFor(sound ?? '') ? sound! : DEFAULT_PITCH_SOUND, beat: beat !== false };
    if (!instrumentFor(instrument ?? '')) throw new BoardError(`There is no instrument called "${String(instrument).slice(0, 40)}".`);
    return { instrument: instrument!, beat: beat !== false };
}

/** A rhythm or a tune that can be played, or a BoardError saying why it cannot. */
export const playable = (kind: BoardResource['kind'], definition: unknown): BoardResource['definition'] => orSay(() => (kind === 'pitch' ? parsePitch(definition) : parseRhythm(definition)));

/**
 * Cards as a board's music, one event for each in the order they are given: what the tracks are made from, kept with the
 * project so that the board can be opened and made again as it was (format 0.2.1 `resources`).
 *
 * The pitch model (src/music/pitch.ts) writes a tune as scale points in a key. Notation cards are written pitches, with no
 * key signature: as a tune they are in C major, the key with no sharps or flats, so each sounds at the pitch written. Pitch
 * cards are scale points already, in the key the teacher chose.
 */
export function musicOfCards(cards: readonly { readonly card: string; readonly beats?: number }[], input: Played): BoardResource {
    const kind = input.area === 'pitch' ? 'pitch' : 'rhythm', sound = soundOf(kind, input);
    if (cards.length > RHYTHM_LIMITS.events.max) throw new BoardError(`A board can be timed up to ${RHYTHM_LIMITS.events.max} cards long; this one has ${cards.length}. Take some off, or make a second board.`);
    const written = (card: string) => Object.hasOwn(CARD_PITCHES, card);
    const eventOf = kind === 'pitch'
        ? ({ card, beats }: { card: string; beats?: number }) => ({ ...(written(card) ? scalePointOf(C_MAJOR, CARD_PITCHES[card])! : CARD_NOTES[card]), beats: beats ?? 1 })
        : ({ card }: { card: string }) => ({ beats: CARD_LENGTH[card] ?? 1, onsets: CARD_BEATS[card] });
    const definition = playable(kind, {
        version: 1, id: 'my-board', title: input.title, tempo: input.tempo, beatsPerBar: 4, countIn: input.countIn ?? 4,
        ...(kind === 'pitch' ? { tonic: cards.some(({ card }) => written(card)) ? C_MAJOR : (input.tonic ?? C_MAJOR) } : {}),
        events: cards.map((c, i) => ({ id: `card-${i + 1}`, ...eventOf(c) })),
    });
    return { id: 'board', kind, set: input.set ?? kind, definition: JSON.parse(JSON.stringify(definition)), sound };
}

/**
 * The cards of a board in the order they are played, which is the order its pages are read in, and how many of its tiles are
 * none of its area's. Throws a BoardError for a board with no card on it.
 */
function cardsInOrder(pages: readonly CardsPage[], area: Played['area']) {
    const ordered: { page: number; tile: number; card: string; beats?: number }[] = [];
    let skipped = 0;
    const known = area === 'pitch' ? { ...CARD_NOTES, ...CARD_PITCHES } : CARD_BEATS;
    pages.forEach((page, p) => {
        for (const t of readingOrder(page.tiles)) {
            const { card, beats } = page.tiles[t];
            if (card !== undefined && Object.hasOwn(known, card)) ordered.push({ page: p, tile: t, card, beats });
            else skipped++;
        }
    });
    if (ordered.length === 0) throw new BoardError(skipped > 0 ? NO_CARD : 'Put at least one card on the board first.');
    return { ordered, skipped };
}

/** The music of a board as it lies, with no video made of it: what compileBoard keeps with the video it makes. */
export const musicOfBoard = (pages: readonly CardsPage[], input: Played): BoardResource => musicOfCards(cardsInOrder(pages, input.area).ordered, input);

/** When each event of a board's music starts and ends, and each of its beats and sounds. */
export const scheduleOf = ({ kind, definition }: Pick<BoardResource, 'kind' | 'definition'>): Schedule => (
    schedule(kind === 'pitch' ? toRhythm(definition as PitchDefinition) : definition as RhythmDefinition));

/**
 * A board's music as its two tracks, WAV files named as a board's are, with their asset records and how long they are:
 * the Backing track is the beat; the Full track the beat (unless the music is played without it) with the sounds.
 */
export function tracksOf(music: BoardResource) {
    const sched = scheduleOf(music);
    let clicks: Hit[], sounds: Hit[], seconds: number;
    if (music.kind === 'pitch') ({ clicks, bells: sounds, seconds } = orSay(() => pitchHitsOf(music.definition as PitchDefinition, music.sound.sound)));
    else {
        const voices = instrumentFor(music.sound.instrument ?? '')!.voices();
        clicks = clickHits(sched);
        sounds = sched.events.flatMap((e) => e.onsets).map((at, n) => ({ at, voice: voices[n % voices.length], gain: HIT_GAIN }));
        seconds = tracksSeconds(sched);
    }
    const backing = encodeWav(mixHits([...clicks], seconds), SAMPLE_RATE);
    const full = encodeWav(mixHits([...(music.sound.beat ? clicks : []), ...sounds], seconds), SAMPLE_RATE);
    const fullId = assetId(full), backingId = assetId(backing);
    const assets: AssetRecord[] = [
        { id: fullId, kind: 'audio', bytes: full.length, name: TRACK_NAMES.full },
        // With no sound on the board (every card a rest) the two tracks are one: the beat. It is listed once.
        ...(backingId === fullId ? [] : [{ id: backingId, kind: 'audio' as const, bytes: backing.length, name: TRACK_NAMES.backing }]),
    ];
    return { full, backing, fileNames: TRACK_NAMES, seconds, assets, audio: { full: fullId, backing: backingId } };
}

/** A made project as a file, by the way Save goes. Throws a BoardError where the project is not whole. */
export function fileOf(draft: ProjectDraft, date = GENERATED_AT): SaveFile {
    const { model, issues } = buildModel(draft);
    if (issues.length > 0) throw new BoardError(`The board could not be built cleanly: ${issues.map((i) => i.message).join(' ')}`);
    return serialize(model, { date });
}

/** The project and tracks for a board. Throws a BoardError saying what is wrong (no cards, too many, a bad tempo or instrument). */
export function compileBoard(input: BoardInput): CompiledBoard {
    const { ordered, skipped } = cardsInOrder(input.pages, input.area);
    const music = musicOfCards(ordered, input), { events } = scheduleOf(music);
    const { full, backing, fileNames, seconds, assets, audio } = tracksOf(music);

    // It starts in the lanes where they can show its board (a board of bells the stave can write), and on the conveyor
    // where they cannot.
    const lanes = boardInLanes(music.set, music.kind === 'pitch' ? music.definition as PitchDefinition : null);
    const project = fileOf({
        title: input.title,
        mode: 'karaoke',
        pages: input.pages.map((p) => ({ width: p.width, height: p.height, legacySequence: [], tiles: p.tiles.map((t) => ({ x: t.x, y: t.y, width: t.width, height: t.height, picture: t.picture })) })),
        steps: ordered.map((o, i) => ({ page: o.page, sym: o.tile, timing: { start: events[i].start, end: events[i].end, direction: '' } })),
        round: { start: -1, end: -1 },
        settings: { style: lanes.ok ? lanesStart() : defaultStyle(), grid: withGrid(defaultGrid(), input.grid ?? FIRST_GRID), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view' },
        names: { pdfName: '', imageNames: [], audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets,
        audio,
        resources: [music],
    }, input.date);
    return { project, full, backing, fileNames, seconds, timed: ordered.length, skipped, lanes };
}
