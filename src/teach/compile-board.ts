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
// Pure: no page, no audio context.

import { sha256Bytes, toHex } from '../assets/sha256';
import type { LanesStyle } from '../lanes/layout';
import { LEVELS } from '../audio/levels';
import { type Hit, mixHits, SAMPLE_RATE } from '../audio/synth';
import { encodeWav } from '../audio/wav.mjs';
import { FIRST_GRID, withGrid, type BoardKept } from '../geometry/board-grid';
import { parsePitch, scalePointOf, toRhythm, type PitchDefinition } from '../music/pitch';
import { parseRhythm, RHYTHM_LIMITS, schedule, type RhythmDefinition } from '../music/rhythm';
import { buildModel, defaultGrid, defaultScaffold, defaultStyle, serialize, type AssetRecord, type BoardResource, type ProjectDraft, type SaveFile } from '../project';
import { followCanon, followRound, placesByIdentity, type CanonMarks, type ClearedMark, type EntryKeys, type RoundLoop } from '../project/marks';
import { boardInLanes, lanesStart, styleAgain } from './board-lanes';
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
    /** The grid the board is on, kept with its video so that the board comes back on it; the first one if left out. Not asked where `settings` are given, which hold it. */
    readonly grid?: BoardKept;
    /** The settings the project carries (its style, grid and so on), where a board is made again and what the person chose must stay. */
    readonly settings?: ProjectDraft['settings'];
    /**
     * With `settings`: the lanes style the video they come from is owed, being on the conveyor only because the lanes
     * could not show its board (none, if left out or false). Where it is owed one and they can show this board, the
     * video goes back into it (styleAgain).
     */
    readonly lanesOwed?: LanesStyle | false;
    /** Beats of clicks before the first card; 4 if left out. */
    readonly countIn?: number;
    /** The cards the board is made from (a resource set's id), recorded with its music; the area's name if left out. */
    readonly set?: string;
    /**
     * The round loop and the canon's marks on the video a board is made again from (the Result view), and the tile each
     * place they name is on. Each mark goes with its tile into the video made again; one whose tile is not a card of
     * the board, or that the cards' order leaves out of order, is cleared and listed in `cleared`.
     */
    readonly marks?: BoardMarks;
    readonly date?: string;
}

/** Where a tile is on the board: its page, and its number among that page's tiles as `pages` lists them. */
export interface TilePlace {
    readonly page: number;
    readonly tile: number;
}

/** The marks on a video: places in its two lists of tiles, and the tile of the board at each place (null for none). */
export interface BoardMarks {
    /** Places in the drawn order, `order`. */
    readonly round: RoundLoop;
    /** Places in the song's list of tiles, `list`. */
    readonly canon: CanonMarks;
    readonly order: readonly (TilePlace | null)[];
    readonly list: readonly (TilePlace | null)[];
}

export class BoardError extends Error {
    constructor(message: string) { super(message); this.name = 'BoardError'; }
}

export interface CompiledBoard {
    readonly project: SaveFile;
    readonly full: Uint8Array;
    readonly backing: Uint8Array;
    readonly fileNames: { readonly full: string; readonly backing: string };
    readonly seconds: number;
    /** How many cards were timed, and how many tiles were left out because they are not cards. */
    readonly timed: number;
    readonly skipped: number;
    /** The marks (`marks`) that could not go with their tiles, to be said; none where no marks were given. */
    readonly cleared: readonly ClearedMark[];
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

/**
 * A board's two tracks, as WAV files named as a board's are, and their asset records: the Backing track is the beat; the
 * Full track the beat (unless `beat` is false) with the sounds.
 */
export function boardTracks(clicks: readonly Hit[], sounds: readonly Hit[], seconds: number, beat: boolean | undefined) {
    const backing = encodeWav(mixHits([...clicks], seconds), SAMPLE_RATE);
    const full = encodeWav(mixHits([...(beat === false ? [] : clicks), ...sounds], seconds), SAMPLE_RATE);
    const fileNames = { full: 'my-board-full.wav', backing: 'my-board-backing.wav' };
    const fullId = assetId(full), backingId = assetId(backing);
    const assets: AssetRecord[] = [
        { id: fullId, kind: 'audio', bytes: full.length, name: fileNames.full },
        { id: backingId, kind: 'audio', bytes: backing.length, name: fileNames.backing },
    ];
    return { full, backing, fileNames, assets, audio: { full: fullId, backing: backingId } };
}

/**
 * The marks of the video a board is made again from (`marks`), each moved to where its tile is on the board made again,
 * whose cue at each step is the tile `steps` gives. A mark is never moved onto another tile: one whose tile is not a cue
 * any more, or that the cues' order leaves out of order, is cleared and listed. With no marks, nothing is marked.
 */
export function marksFollowing(marks: BoardMarks | undefined, steps: readonly TilePlace[], settings: ProjectDraft['settings']): {
    round: RoundLoop; settings: ProjectDraft['settings']; cleared: ClearedMark[];
} {
    if (!marks) return { round: { start: -1, end: -1 }, settings, cleared: [] };
    const cues: EntryKeys[] = steps.map((o) => ({ tile: `${o.page}/${o.tile}` }));
    const keys = (tiles: readonly (TilePlace | null)[]): EntryKeys[] => tiles.map((t) => (t ? { tile: `${t.page}/${t.tile}` } : {}));
    const r = followRound(marks.round, placesByIdentity(keys(marks.order), cues));
    const c = followCanon(marks.canon, placesByIdentity(keys(marks.list), cues), marks.list.length);
    return {
        round: r.round,
        settings: {
            ...settings,
            style: {
                ...settings.style, canonEntries: c.marks.entries, canonStarts: c.marks.starts, canonEnds: c.marks.ends,
                canonLoopStart: c.marks.loopStart, canonLoopEnd: c.marks.loopEnd,
            },
        },
        cleared: [...r.cleared, ...c.cleared],
    };
}
/** Middle C as a MIDI note: do of C major. */
const C_MAJOR = 60;
/** How loud an instrument's sound is on a rhythm board: a clap's level in the app's one table (src/audio/levels.ts). */
const HIT_GAIN = LEVELS.clap;

/** The project and tracks for a board. Throws a BoardError saying what is wrong (no cards, too many, a bad tempo or instrument). */
export function compileBoard(input: BoardInput): CompiledBoard {
    const pitch = input.area === 'pitch';
    const instrument = pitch ? undefined : instrumentFor(input.instrument ?? '');
    if (!pitch && !instrument) throw new BoardError(`There is no instrument called "${String(input.instrument).slice(0, 40)}".`);

    const ordered: { page: number; tile: number; card: string; beats: number }[] = [];
    let skipped = 0;
    const known = pitch ? { ...CARD_NOTES, ...CARD_PITCHES } : CARD_BEATS;
    input.pages.forEach((page, p) => {
        for (const t of readingOrder(page.tiles)) {
            const { card, beats } = page.tiles[t];
            if (card !== undefined && Object.hasOwn(known, card)) ordered.push({ page: p, tile: t, card, beats: pitch ? (beats ?? 1) : (CARD_LENGTH[card] ?? 1) });
            else skipped++;
        }
    });
    if (ordered.length === 0) throw new BoardError('Put at least one card on the board first.');
    if (ordered.length > RHYTHM_LIMITS.events.max) throw new BoardError(`A board can be timed up to ${RHYTHM_LIMITS.events.max} cards long; this one has ${ordered.length}. Take some off, or make a second board.`);

    let sched: ReturnType<typeof schedule>;
    let clicks: Hit[], sounds: Hit[], seconds: number;
    let definition: BoardResource['definition'];
    // The board's tune where it is one of pitches: what the lanes are asked whether they can show (boardInLanes).
    let tune: PitchDefinition | null = null;
    try {
        if (pitch) {
            // The pitch model (src/music/pitch.ts) writes a tune as scale points in a key. Notation cards are written
            // pitches, with no key signature: as a tune they are in C major, the key with no sharps or flats, so each
            // sounds at the pitch written. Pitch cards are scale points already, in the key the teacher chose.
            const written = ordered.some((o) => Object.hasOwn(CARD_PITCHES, o.card));
            const tonic = written ? C_MAJOR : (input.tonic ?? C_MAJOR);
            const noteOf = (card: string) => (Object.hasOwn(CARD_PITCHES, card) ? scalePointOf(C_MAJOR, CARD_PITCHES[card])! : CARD_NOTES[card]);
            const def: PitchDefinition = parsePitch({
                version: 1, id: 'my-board', title: input.title, tempo: input.tempo, beatsPerBar: 4, countIn: input.countIn ?? 4, tonic,
                events: ordered.map((o, i) => ({ id: `card-${i + 1}`, ...noteOf(o.card), beats: o.beats })),
            });
            definition = def;
            tune = def;
            sched = schedule(toRhythm(def));
            ({ clicks, bells: sounds, seconds } = pitchHitsOf(def, input.sound));
        } else {
            const def: RhythmDefinition = parseRhythm({
                version: 1, id: 'my-board', title: input.title, tempo: input.tempo, beatsPerBar: 4, countIn: input.countIn ?? 4,
                events: ordered.map((o, i) => ({ id: `card-${i + 1}`, beats: o.beats, onsets: CARD_BEATS[o.card] })),
            });
            definition = def;
            sched = schedule(def);
            seconds = tracksSeconds(sched);
            const voices = instrument!.voices();
            let n = 0;
            sounds = [];
            for (const e of sched.events) for (const at of e.onsets) sounds.push({ at, voice: voices[n++ % voices.length], gain: HIT_GAIN });
            clicks = clickHits(sched);
        }
    } catch (e) {
        throw new BoardError((e as Error).message);
    }
    const { full, backing, fileNames, assets, audio } = boardTracks(clicks, sounds, seconds, input.beat);

    // The marks on the video it is made again from go with their cards (KD83). Made again from the same board, every card
    // is where it was; a mark is never moved onto another card, so one that cannot follow its own is cleared, and said.
    // A video made for the first time starts in the lanes where they can show its board (a board of bells the stave can
    // write), and on the conveyor where they cannot. Made again, it keeps the style it was given, but for the one the
    // lanes come back to (styleAgain).
    const set = input.set ?? (pitch ? 'pitch' : 'rhythm');
    const lanes = boardInLanes(set, tune);
    const given: ProjectDraft['settings'] = input.settings
        ? { ...input.settings, style: styleAgain(input.settings.style, input.lanesOwed ?? false, lanes.ok) }
        : { style: lanes.ok ? lanesStart() : defaultStyle(), grid: withGrid(defaultGrid(), input.grid ?? FIRST_GRID), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view' };
    const { round, settings, cleared } = marksFollowing(input.marks, ordered, given);

    const draft: ProjectDraft = {
        title: input.title,
        mode: 'karaoke',
        pages: input.pages.map((p) => ({ width: p.width, height: p.height, legacySequence: [], tiles: p.tiles.map((t) => ({ x: t.x, y: t.y, width: t.width, height: t.height, picture: t.picture })) })),
        steps: ordered.map((o, i) => ({ page: o.page, sym: o.tile, timing: { start: sched.events[i].start, end: sched.events[i].end, direction: '' } })),
        round,
        settings,
        names: { pdfName: '', imageNames: [], audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets,
        audio,
        // What it was made from and how it was played, so the board can be opened and made again as it was (format 0.2.1).
        resources: [{
            id: 'board', kind: pitch ? 'pitch' : 'rhythm', set,
            definition: JSON.parse(JSON.stringify(definition)),
            sound: pitch
                ? { sound: pitchSoundFor(input.sound ?? '') ? input.sound! : DEFAULT_PITCH_SOUND, beat: input.beat !== false }
                : { instrument: instrument!.id, beat: input.beat !== false },
        }],
    };
    const { model, issues } = buildModel(draft);
    if (issues.length > 0) throw new BoardError(`The board could not be built cleanly: ${issues.map((i) => i.message).join(' ')}`);
    return { project: serialize(model, { date: input.date ?? GENERATED_AT }), full, backing, fileNames, seconds, timed: ordered.length, skipped, cleared, lanes };
}
