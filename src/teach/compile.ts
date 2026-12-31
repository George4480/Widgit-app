// Making a Rhythm set: a rhythm and a card set in, a See Song project and its two
// tracks out.
//
// The project is exactly what a saved file holds (format 0.2.0, built by the same
// `buildModel` and `serialize` that Save uses), so a set goes through the same door as
// a file a teacher opens: `loadProject`, then everything See Song already does with a
// project (restyle it, play it, export it) works on it, with no code of its own.
//
// What it makes:
//   - one tile for each DIFFERENT card the rhythm needs, square, so a picture is never
//     stretched, laid out in a row on one page with no board behind it;
//   - one step in the reading order for each event, carrying its own timing, so a step
//     ends exactly where the next begins (a rest is a step too: its card shows, and
//     nothing sounds);
//   - the Backing track, the clicks alone, so a class makes the sounds over it;
//   - the Full track, the clicks and the claps.
//
// Everything is worked out from the definition alone: the same inputs give the same
// project and the same bytes, so a set can be made again, at another tempo or with
// other cards, and only what changed changes (tile and step ids follow the order the
// cards are first used, not the cards themselves). Pure: no page, no audio context.

import { sha256Bytes, toHex } from '../assets/sha256';
import { LEVELS, clickLevel } from '../audio/levels';
import { clap, click, mixHits, SAMPLE_RATE, type Hit, type Voice } from '../audio/synth';
import { encodeWav } from '../audio/wav.mjs';
import { parseRhythm, schedule, type RhythmDefinition, type Schedule } from '../music/rhythm';
import { defaultGrid, defaultScaffold, defaultStyle } from '../project/defaults';
import { buildModel, type ProjectDraft } from '../project/draft';
import type { SaveFile } from '../project/file';
import type { AssetRecord } from '../project/model';
import { serialize } from '../project/serialize';
import { cardFor, NoArtError, type Card, type CardArt, type CardSet } from './cards';

/** The side of every tile on the page, in the page's own pixels. A card is square, so is its tile. */
export const TILE_SIDE = 480;
/** The space between tiles, and round them. */
const GAP = 40;
/** Quiet at the end of both tracks, so the last sound rings out before the video stops. */
const TAIL_SECONDS = 0.6;
/** How loud each sound is: the app's one table's (src/audio/levels.ts), where the loudest moment, a clap on an accented click, stays under 1. */
const CLAP_GAIN = LEVELS.clap;
/** How many different claps take turns, so a run of claps is not the same sound over and over. */
const CLAP_VARIANTS = 4;
/** What a generated project says it was written at: fixed, so the same set is the same bytes every time. */
export const GENERATED_AT = '2026-12-12T00:00:00.000Z';

export interface CompileInput {
    readonly definition: RhythmDefinition;
    readonly cards: CardSet;
    /** The picture of each card the rhythm needs, by card id. */
    readonly art: Readonly<Record<string, CardArt>>;
    /** What the project says it was written at. Leave it out for the fixed one. */
    readonly date?: string;
}

export interface CompiledSet {
    /** The project, as the JSON a saved file holds: hand it to `loadProject({ json })`. */
    readonly project: SaveFile;
    /** The Full track as a WAV file: the clicks and the claps. */
    readonly full: Uint8Array;
    /** The Backing track as a WAV file: the clicks alone. */
    readonly backing: Uint8Array;
    /** What to call the two files. */
    readonly fileNames: { readonly full: string; readonly backing: string };
    /** Each different card the rhythm uses, in the order they first appear. */
    readonly cards: readonly Card[];
    /** How long both tracks run. */
    readonly seconds: number;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of some bytes, with no page or Node API needed (a picture goes into a project as a data URL). */
export function toBase64(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
        const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63]
            + (b === undefined ? '=' : ALPHABET[(n >> 6) & 63]) + (c === undefined ? '=' : ALPHABET[n & 63]);
    }
    return out;
}

/** True if the bytes start the way a file of that kind does, so a wrong or damaged file is caught here and not on the page. */
function looksLike(mime: CardArt['mime'], bytes: Uint8Array): boolean {
    if (mime === 'image/jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

interface Voices { plain: Voice; accent: Voice; claps: Voice[] }
let made: Voices | null = null;
const voices = (): Voices => (made ??= {
    plain: click(false),
    accent: click(true),
    claps: Array.from({ length: CLAP_VARIANTS }, (_, i) => clap(i + 1)),
});

const assetId = (bytes: Uint8Array): string => `sha256:${toHex(sha256Bytes(bytes))}`;

/** The beat: a click on every beat of a schedule, the first of each bar accented. Both tracks of every set carry it. */
export function clickHits(sched: Schedule): Hit[] {
    const v = voices();
    return sched.clicks.map((c) => ({ at: c.at, voice: c.accent ? v.accent : v.plain, gain: clickLevel(c.accent) }));
}

/** How long the tracks of a schedule run: to the end of the last event, and a quiet tail after it. */
export const tracksSeconds = (sched: Schedule): number => sched.endsAt + TAIL_SECONDS;

/** The hits of the two tracks: the clicks (both tracks) and the claps (the Full track only). */
export function hitsOf(def: RhythmDefinition): { clicks: Hit[]; claps: Hit[]; seconds: number } {
    const sched = schedule(def);
    const v = voices();
    const clicks = clickHits(sched);
    const claps: Hit[] = [];
    let n = 0;
    for (const e of sched.events) for (const at of e.onsets) claps.push({ at, voice: v.claps[n++ % CLAP_VARIANTS], gain: CLAP_GAIN });
    return { clicks, claps, seconds: tracksSeconds(sched) };
}

/** One event of a set as it is shown: when it starts and ends (seconds from the start of the tracks) and the card it is drawn with. */
export interface TimedCard {
    readonly start: number;
    readonly end: number;
    readonly card: Card;
}

/** Everything a set is made of, once the music (rhythm or pitch) has been turned into cards, times and sounds. */
export interface SetParts {
    readonly id: string;
    readonly title: string;
    readonly events: readonly TimedCard[];
    /** The picture of each card the events use, by card id. */
    readonly art: Readonly<Record<string, CardArt>>;
    /** The beat: on both tracks. */
    readonly clicks: readonly Hit[];
    /** What the class makes or sings (the claps, the bells): on the Full track only. */
    readonly sounds: readonly Hit[];
    readonly seconds: number;
    readonly date?: string;
}

/**
 * The part every set shares, whatever its music: one square tile for each different card, in the order the
 * cards are first used; one step for each event with its own timing; the two tracks; and the project built by
 * the same `buildModel` and `serialize` that Save uses. Throws a NoArtError if a card has no usable picture.
 */
export function buildSet(parts: SetParts): CompiledSet {
    const used: Card[] = [];
    const tileOfCard = new Map<string, number>();
    const tileOfEvent = parts.events.map(({ card }) => {
        let tile = tileOfCard.get(card.id);
        if (tile === undefined) {
            tile = used.length;
            used.push(card);
            tileOfCard.set(card.id, tile);
        }
        return tile;
    });
    const pictures = used.map((card) => {
        const art = Object.hasOwn(parts.art, card.id) ? parts.art[card.id] : undefined;
        if (!art || !looksLike(art.mime, art.bytes)) throw new NoArtError(card.id);
        return `data:${art.mime};base64,${toBase64(art.bytes)}`;
    });

    // The two tracks.
    const backing = encodeWav(mixHits(parts.clicks, parts.seconds), SAMPLE_RATE);
    const full = encodeWav(mixHits([...parts.clicks, ...parts.sounds], parts.seconds), SAMPLE_RATE);
    const fileNames = { full: `${parts.id}-full.wav`, backing: `${parts.id}-backing.wav` };
    const fullId = assetId(full);
    const backingId = assetId(backing);
    const assets: AssetRecord[] = [
        { id: fullId, kind: 'audio', bytes: full.length, name: fileNames.full },
        { id: backingId, kind: 'audio', bytes: backing.length, name: fileNames.backing },
    ];

    const draft: ProjectDraft = {
        title: parts.title,
        mode: 'karaoke',
        pages: [{
            width: GAP + used.length * (TILE_SIDE + GAP),
            height: TILE_SIDE + 2 * GAP,
            legacySequence: [],
            tiles: used.map((_, i) => ({ x: GAP + i * (TILE_SIDE + GAP), y: GAP, width: TILE_SIDE, height: TILE_SIDE, picture: pictures[i] })),
        }],
        steps: parts.events.map((e, i) => ({ page: 0, sym: tileOfEvent[i], timing: { start: e.start, end: e.end, direction: '' } })),
        round: { start: -1, end: -1 },
        settings: { style: defaultStyle(), grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view' },
        names: { pdfName: '', imageNames: [], audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets,
        audio: { full: fullId, backing: backingId },
    };
    const { model, issues } = buildModel(draft);
    if (issues.length > 0) throw new Error(`The set could not be built cleanly: ${issues.map((i) => i.message).join(' ')}`);
    return { project: serialize(model, { date: parts.date ?? GENERATED_AT }), full, backing, fileNames, cards: used, seconds: parts.seconds };
}

/**
 * A Rhythm set: a project and its two tracks. Throws a RhythmError if the rhythm is not valid, a
 * NoCardError if the card set has no card for one of its events, and a NoArtError if a card
 * has no usable picture, each saying what was wrong.
 */
export function compile(input: CompileInput): CompiledSet {
    const def = parseRhythm(input.definition);
    const sched = schedule(def);
    const events = def.events.map((event, i) => ({ start: sched.events[i].start, end: sched.events[i].end, card: cardFor(input.cards, event) }));
    const { clicks, claps, seconds } = hitsOf(def);
    return buildSet({ id: def.id, title: def.title, events, art: input.art, clicks, sounds: claps, seconds, date: input.date });
}
