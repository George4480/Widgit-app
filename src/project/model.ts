// The canonical project model: what a See Song project IS, apart from how it is
// stored (a JSON file, a package) and how it is held while the app runs.
//
// Three rules shape it.
//
// 1. Identity. Every source tile and every occurrence (one step of the reading
//    order) has a stable id, so anything recorded about an occurrence stays with
//    that occurrence whatever is edited, repeated, reordered, saved or migrated.
//    A recorded timing is never kept in a parallel array that can slide.
//
// 2. Assets are identified by content. A board, a picture or a track is named by
//    the SHA-256 of its bytes. A file name is only a hint for a person.
//
// 3. Nothing here touches the page. No DOM, no canvas, no file reading: the
//    model is plain data, so the same code loads a file in the browser, checks a
//    file in a unit test, and later builds a set of pictures and tracks from a
//    musical definition.

import type { GridConfig, ScaffoldConfig, StyleConfig } from '../types';
import type { BoardResource } from './resources';

export const APP_NAME = 'See Song';
/** The format this build writes. 0.2.1 adds `resources`: the music a board made from cards was made with. */
export const FORMAT_VERSION = '0.2.1';
/** `app` values a file may carry: the current name and the one it had before. */
export const ACCEPTED_APP_NAMES: readonly string[] = ['See Song', 'Widget Machine'];

export type TileId = string;
export type OccurrenceId = string;
/** `sha256:` followed by 64 lowercase hex digits. */
export type AssetId = string;

/** The next number each kind of id will be given. Only ever increases, so an id is never reused. */
export interface IdCounters {
    tile: number;
    occurrence: number;
}

/** What was recorded for one occurrence at the Sync stage. */
export interface ModelTiming {
    start: number;
    end: number;
    /** A performance direction typed for this occurrence ("clap", "louder"); empty for none. */
    direction: string;
}

export interface ModelTile {
    id: TileId;
    x: number;
    y: number;
    width: number;
    height: number;
    /** A custom picture for this tile, as an embedded data URL. Absent: the tile shows its board. */
    picture?: string;
}

/** Where a page's artwork comes from: page `page` (1-based) of the asset. */
export interface PageSource {
    asset: AssetId;
    page: number;
}

export interface ModelPage {
    width: number;
    height: number;
    source?: PageSource;
    /**
     * The per-page order older versions wrote (indices into this page's tiles).
     * Kept as it was so a file written from here reads the same in an older build;
     * the reading order is `sequence`.
     */
    legacySequence: number[];
    tiles: ModelTile[];
}

/** One step of the reading order. The same tile may occur many times, each with its own marks. */
export interface ModelOccurrence {
    id: OccurrenceId;
    tile: TileId;
    /** The first scaffold stage at which this occurrence is hidden; absent or 0 for never. */
    removalLevel?: number;
    /** Absent for an occurrence nothing has been recorded for. */
    timing?: ModelTiming;
}

/** The round loop. A boundary is an occurrence, not a position; null is not set. */
export interface ModelRound {
    start: OccurrenceId | null;
    end: OccurrenceId | null;
}

export interface ModelSettings {
    style: StyleConfig;
    grid: GridConfig;
    scaffold: ScaffoldConfig;
    latencyOffset: number;
    /** The stage the project was left on. Absent in files that did not record it. */
    view?: string;
}

export type AssetKind = 'pdf' | 'image' | 'audio';

export interface AssetRecord {
    id: AssetId;
    kind: AssetKind;
    bytes: number;
    /** The file's name when it was imported. A hint for people; never used to identify it. */
    name?: string;
}

export interface ModelAudio {
    /** The Full track (the one with the voices), by content. */
    full?: AssetId;
    /** The Backing track, by content. */
    backing?: AssetId;
}

/** File names as the project last saw them, for messages ("this project used a4p-4x4.pdf"). */
export interface SourceNames {
    pdfName: string;
    imageNames: string[];
    audioVocalName: string;
    audioBackingName: string;
}

export interface ProjectModel {
    title: string;
    mode: string;
    pages: ModelPage[];
    /**
     * The reading order. Empty means every tile, page by page: an order nobody has
     * set. Marks that belong to an occurrence (a timing, a round boundary) need an
     * occurrence to live on, so a project that has any is never empty.
     */
    sequence: ModelOccurrence[];
    round: ModelRound;
    settings: ModelSettings;
    names: SourceNames;
    /** Every asset the project refers to, in id order. */
    assets: AssetRecord[];
    audio: ModelAudio;
    ids: IdCounters;
    /** The music a board made from cards was made with (src/project/resources.ts). Absent for every other project. */
    resources?: BoardResource[];
}

export const emptyNames = (): SourceNames => ({ pdfName: '', imageNames: [], audioVocalName: '', audioBackingName: '' });
