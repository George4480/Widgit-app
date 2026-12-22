// The saved file, as this build writes it (format 0.2.1; 0.2.2 for a project that holds a track correction; 0.2.3
// for one that holds a Reduced vocal version).
//
// Every field the previous build reads is still written, in the shape it reads
// it, so a build from before this one opens the file. The newer fields (ids, the
// asset records and the page sources in 0.2.0; the music a board made from cards
// was made with in 0.2.1; the backing track's place against the full track in 0.2.2; the Reduced vocal version in
// 0.2.3) are additions an older build leaves out.

import type { GridConfig, ScaffoldConfig, StyleConfig } from '../types';
import type { AssetRecord, IdCounters, ModelAlignment, ModelAudio, ModelVersions, PageSource, SourceNames } from './model';
import type { BoardResource } from './resources';

export interface SaveFileTile {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /** Always empty and 0: nothing ever wrote a tile-level direction or time. Kept so an older build reads the file. */
    direction: string;
    startTime: number;
    endTime: number;
    customImageBase64: string;
}

export interface SaveFilePage {
    pageIndex: number;
    width: number;
    height: number;
    symbols: SaveFileTile[];
    /** The per-page order older versions wrote. */
    sequence: number[];
    source?: PageSource;
}

export interface SaveFileStep {
    id?: string;
    page: number;
    sym: number;
    removalLevel?: number;
}

export interface SaveFileTiming {
    id?: string;
    st: number;
    et: number;
    dir: string;
}

export interface SaveFile {
    app: string;
    version: string;
    date: string;
    songTitle: string;
    mode: string;
    sourceFiles: SourceNames;
    styleConfig: StyleConfig;
    gridConfig: GridConfig;
    scaffold: ScaffoldConfig;
    latencyOffset: number;
    currentView?: string;
    globalSequence: SaveFileStep[];
    /** One per step of the reading order (one per tile when the order is unset), in the same order. */
    timings: SaveFileTiming[];
    round: { start: number; end: number };
    pages: SaveFilePage[];
    ids: IdCounters;
    assets?: AssetRecord[];
    audio?: ModelAudio;
    /** Format 0.2.1: the music a board made from cards was made with. */
    resources?: BoardResource[];
    /** Format 0.2.2: the backing track's place against the full track. Present only when the project holds one. */
    timing?: { alignment: ModelAlignment };
    /** Format 0.2.3: the Reduced vocal version of the song. Present only when the project holds one. */
    versions?: ModelVersions;
}
