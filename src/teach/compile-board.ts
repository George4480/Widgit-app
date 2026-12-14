// Timing a board made from cards. The teacher lays Rhythm cards out on blank pages (src/workspace/make-board.ts);
// each card lasts one beat and says how that beat is divided (src/teach/resource-sets.ts), so given a tempo and an
// instrument there is nothing to tap: the order is the reading order of the page, the times follow from the tempo, and
// the two tracks are made in the browser as the Rhythm sets' were.
//
// What it makes is a See Song project through the same `buildModel` and `serialize` that Save uses, with the teacher's own
// pages and tiles kept as they are laid out and a step, with its own timing, for each card in reading order, plus the
// Backing track (the clicks) and the Full track (the clicks and the instrument on every syllable). A tile that is not
// one of the area's cards (a picture the teacher added) is kept on its page and left out of the timing.
// Pure: no page, no audio context.

import { sha256Bytes, toHex } from '../assets/sha256';
import { type Hit, mixHits, SAMPLE_RATE } from '../audio/synth';
import { encodeWav } from '../audio/wav.mjs';
import { parseRhythm, RHYTHM_LIMITS, schedule, type RhythmDefinition } from '../music/rhythm';
import { buildModel, defaultGrid, defaultScaffold, defaultStyle, serialize, type AssetRecord, type ProjectDraft, type SaveFile } from '../project';
import { clickHits, GENERATED_AT, tracksSeconds } from './compile';
import { instrumentFor } from './instruments';
import { CARD_BEATS } from './resource-sets';

export interface BoardTile {
    readonly x: number; readonly y: number; readonly width: number; readonly height: number;
    /** The picture as a data URL. */
    readonly picture: string;
    /** The card it is, if it is one of the area's cards. */
    readonly card?: string;
}
export interface BoardPage { readonly width: number; readonly height: number; readonly tiles: readonly BoardTile[] }

export interface BoardInput {
    readonly title: string;
    readonly pages: readonly BoardPage[];
    /** Beats a minute. */
    readonly tempo: number;
    /** An id from src/teach/instruments.ts. */
    readonly instrument: string;
    /** Beats of clicks before the first card; 4 if left out. */
    readonly countIn?: number;
    readonly date?: string;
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
}

/** Where the tiles of a page fall in reading order: rows from the top (tiles whose middles are within 0.6 of a tile's height share a row), each row left to right. Returns indexes into `tiles`. */
export function readingOrder(tiles: readonly Pick<BoardTile, 'x' | 'y' | 'width' | 'height'>[]): number[] {
    const byMiddle = tiles.map((t, i) => ({ i, cy: t.y + t.height / 2, x: t.x, h: t.height })).sort((a, b) => a.cy - b.cy || a.x - b.x);
    const rows: { cy: number; h: number; items: typeof byMiddle }[] = [];
    for (const t of byMiddle) {
        const row = rows.find((r) => Math.abs(r.cy - t.cy) <= 0.6 * Math.max(r.h, t.h));
        if (row) row.items.push(t); else rows.push({ cy: t.cy, h: t.h, items: [t] });
    }
    return rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x).map((t) => t.i));
}

const assetId = (bytes: Uint8Array): string => `sha256:${toHex(sha256Bytes(bytes))}`;
const HIT_GAIN = 0.5;

/** The project and tracks for a board. Throws a BoardError saying what is wrong (no cards, too many, a bad tempo or instrument). */
export function compileBoard(input: BoardInput): CompiledBoard {
    const instrument = instrumentFor(input.instrument);
    if (!instrument) throw new BoardError(`There is no instrument called "${input.instrument.slice(0, 40)}".`);

    const ordered: { page: number; tile: number; card: string }[] = [];
    let skipped = 0;
    input.pages.forEach((page, p) => {
        for (const t of readingOrder(page.tiles)) {
            const card = page.tiles[t].card;
            if (card !== undefined && Object.hasOwn(CARD_BEATS, card)) ordered.push({ page: p, tile: t, card });
            else skipped++;
        }
    });
    if (ordered.length === 0) throw new BoardError('Put at least one card on the board first.');
    if (ordered.length > RHYTHM_LIMITS.events.max) throw new BoardError(`A board can be timed up to ${RHYTHM_LIMITS.events.max} cards long; this one has ${ordered.length}. Take some off, or make a second board.`);

    let def: RhythmDefinition;
    try {
        def = parseRhythm({
            version: 1, id: 'my-board', title: input.title, tempo: input.tempo, beatsPerBar: 4, countIn: input.countIn ?? 4,
            events: ordered.map((o, i) => ({ id: `card-${i + 1}`, beats: 1, onsets: CARD_BEATS[o.card] })),
        });
    } catch (e) {
        throw new BoardError((e as Error).message);
    }
    const sched = schedule(def);
    const seconds = tracksSeconds(sched);

    const voices = instrument.voices();
    let n = 0;
    const sounds: Hit[] = [];
    for (const e of sched.events) for (const at of e.onsets) sounds.push({ at, voice: voices[n++ % voices.length], gain: HIT_GAIN });
    const clicks = clickHits(sched);
    const backing = encodeWav(mixHits(clicks, seconds), SAMPLE_RATE);
    const full = encodeWav(mixHits([...clicks, ...sounds], seconds), SAMPLE_RATE);
    const fileNames = { full: 'my-board-full.wav', backing: 'my-board-backing.wav' };
    const fullId = assetId(full), backingId = assetId(backing);
    const assets: AssetRecord[] = [
        { id: fullId, kind: 'audio', bytes: full.length, name: fileNames.full },
        { id: backingId, kind: 'audio', bytes: backing.length, name: fileNames.backing },
    ];

    const draft: ProjectDraft = {
        title: input.title,
        mode: 'karaoke',
        pages: input.pages.map((p) => ({ width: p.width, height: p.height, legacySequence: [], tiles: p.tiles.map((t) => ({ x: t.x, y: t.y, width: t.width, height: t.height, picture: t.picture })) })),
        steps: ordered.map((o, i) => ({ page: o.page, sym: o.tile, timing: { start: sched.events[i].start, end: sched.events[i].end, direction: '' } })),
        round: { start: -1, end: -1 },
        settings: { style: defaultStyle(), grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view' },
        names: { pdfName: '', imageNames: [], audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets,
        audio: { full: fullId, backing: backingId },
    };
    const { model, issues } = buildModel(draft);
    if (issues.length > 0) throw new BoardError(`The board could not be built cleanly: ${issues.map((i) => i.message).join(' ')}`);
    return { project: serialize(model, { date: input.date ?? GENERATED_AT }), full, backing, fileNames, seconds, timed: ordered.length, skipped };
}
