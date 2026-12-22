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
/** The format a file is written as when it holds nothing newer. 0.2.1 adds `resources`: the music a board made from cards was made with. */
export const FORMAT_VERSION = '0.2.1';
/**
 * 0.2.2 adds `timing.alignment`: where the backing track sits against the full track. A file says the oldest format
 * that holds everything in it (`formatOf`), so only a project that holds a track correction is written as 0.2.2,
 * and every other project is written exactly as before.
 */
export const ALIGNMENT_FORMAT = '0.2.2';
/**
 * 0.2.3 adds `versions`: the Reduced vocal version a teacher has made of the song, with the level of its singing.
 * Only a project that holds one is written as 0.2.3.
 */
export const VERSIONS_FORMAT = '0.2.3';
/**
 * The newest format this build reads and writes. 0.2.4 adds `pages[].source.pageBox`: how much of a PDF's sheet a
 * page is read from, beyond the page area the file defines (src/project/page-box.ts). Only a project with such a
 * page is written as 0.2.4.
 */
export const NEWEST_FORMAT = '0.2.4';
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

/**
 * How far a page reaches beyond its PDF's own page area, on each side of the page as it is shown (after the page's
 * own rotation), in PDF points: whole numbers, none below 0, not all 0 (src/project/page-box.ts).
 */
export interface PageBox {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** Where a page's artwork comes from: page `page` (1-based) of the asset. */
export interface PageSource {
    asset: AssetId;
    page: number;
    /** A PDF page read wider than the page area its file defines. Absent: the page area, as every page was before 0.2.4. */
    pageBox?: PageBox;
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

/**
 * The versions of one song a project keeps beyond its two tracks (format 0.2.3). The Full version is the full track
 * and the Backing only version is the backing track: the project's `audio` says which those are, and nothing more is
 * kept for them. The Reduced vocal version is the two mixed, with the singing at `voice` of its own level, and is
 * kept only once a teacher has made it: a level nobody chose is never written into a project.
 */
export interface ModelVersions {
    reducedVocal: {
        /** The singing's level as a share of its own: above 0 (Backing only) and below 1 (Full). */
        voice: number;
    };
}

export type AlignmentStatus = 'aligned' | 'offset' | 'drift' | 'partial' | 'incompatible';

/**
 * Where the backing track sits against the full track the taps were made on, and so how the backing track is moved
 * wherever its sound is used (format 0.2.2). What the full track plays at T, the backing track plays at
 * `offsetSec + T × (1 + driftPpm / 1,000,000)`. A project holds one only once a teacher has accepted it, or the
 * check has applied it to a new project.
 */
export interface ModelAlignment {
    /** How late the backing track is against the full track at their start, in seconds; negative for early. */
    offsetSec: number;
    /** How much slower than the full track the backing track runs, in parts per million; negative for faster. */
    driftPpm: number;
    /** The backing track's level against the instruments of the full track, in dB, as the check measured it. Kept for blends; nothing is moved by it. */
    levelDb: number;
    /** How sure the check was of its own result, 0 to 1. */
    confidence: number;
    /** What the check called the pair. */
    status: AlignmentStatus;
    /** Whose numbers these are: the check's own (`auto`), or ones a teacher set by ear (`manual`). */
    method: 'auto' | 'manual';
    /** A teacher has listened to the two together and marked them as lined up. */
    checked: boolean;
    /** The two tracks this was made for, by content. It holds for these and no others. */
    checkedHashes: { full: AssetId; backing: AssetId };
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
    /** The backing track's place against the full track (src/project/alignment.ts). Absent until one is accepted. */
    alignment?: ModelAlignment;
    /** The versions of the song a teacher has made beyond its two tracks (src/project/versions.ts). Absent until one is made. */
    versions?: ModelVersions;
}

/** The format a project is written as: the oldest that holds everything in it. */
export const formatOf = (model: { alignment?: unknown; versions?: unknown; pages?: readonly { source?: { pageBox?: unknown } }[] }): string => {
    if (model.pages?.some((page) => page.source?.pageBox)) return NEWEST_FORMAT;
    return model.versions ? VERSIONS_FORMAT : model.alignment ? ALIGNMENT_FORMAT : FORMAT_VERSION;
};

export const emptyNames = (): SourceNames => ({ pdfName: '', imageNames: [], audioVocalName: '', audioBackingName: '' });
