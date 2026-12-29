import type { AssetRecord, ModelAlignment, ModelAudio, ModelVersions, PageSource, SourceNames } from './project/model';
import type { BoardResource } from './project/resources';
import type { BoardKept } from './geometry/board-grid';

export interface SymbolTile {
    /**
     * Stable id of this source tile (t1, t2, ...), handed out by the app and
     * saved with the project. A flat-list entry carries the id of the tile it was
     * cut from. See src/project/model.ts.
     */
    id?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /**
     * "Keep picture shape" for a tile that carries a picture of its own: while on (the default; absent means on)
     * the box keeps the picture's shape when it is resized. Runtime only: not saved in the project file, and
     * carried by undo and redo.
     */
    keepShape?: boolean;
    /** Runtime-only decoded image for a user-supplied tile. Persisted to
     *  saves as ProjectSaveData…symbols[].customImageBase64, not this field. */
    customImage?: HTMLImageElement | null;
    startTime?: number;
    endTime?: number;
    direction?: string;
    globalIndex?: number;
    pageIndex?: number;
    /**
     * Flat-list entries only: the id of the reading-order step (occurrence) this
     * entry was built from. Anything recorded about an occurrence (a timing, a
     * scaffold level) stays with it when the order is edited.
     */
    occurrenceId?: string;
    /**
     * Staged-scaffold removal level for THIS sequence occurrence, mirrored from
     * the backing SequenceStep.removalLevel when the flat list is rebuilt. Used
     * by the renderer. undefined/0 = always visible. See ScaffoldConfig.
     */
    removalLevel?: number;
}

export interface ProjectPage {
    image: HTMLImageElement;
    width: number;
    height: number;
    /**
     * Where this page's picture came from, by content: page `page` (from 1) of
     * the board whose bytes hash to `asset`. Absent for a page that came from no
     * file (a blank board page, a page built from a video). It names the board
     * even while the board itself is not open, so a project reopened without it
     * still knows which one it needs. See src/project/model.ts.
     */
    source?: PageSource;
    /**
     * Source-of-truth tiles for this page (spatially attached to the page).
     * The flat AppState.symbols list is derived from these plus the reading
     * order — edit tiles here, then rebuild the flat list.
     */
    symbols: SymbolTile[];
    /**
     * @deprecated Legacy per-page ordering. Retained only for backward
     * compatibility with saved projects and as a migration fallback — the
     * canonical reading order is AppState.globalSequence, which can span and
     * revisit pages. Do not use in new logic.
     */
    sequence: number[];
}

/** One step in the continuous cross-page reading order. */
export interface SequenceStep {
    /** Stable id of this occurrence (o1, o2, ...). Carried through every edit that moves or copies the step. */
    id?: string;
    page: number;   // page index
    sym: number;    // symbol index within that page
    /**
     * Staged-scaffold removal level for THIS occurrence — "the first scaffold
     * level at which this specific occurrence becomes hidden". Stored against the
     * occurrence, NOT the source tile, so repeated tiles can be removed at
     * different stages. undefined or 0 = always visible; 1 = hidden from Level 1
     * onwards; 2 = from Level 2 onwards; etc. (cumulative). Absent in projects
     * saved before staged scaffold removal existed.
     */
    removalLevel?: number;
}

export interface StyleConfig {
    backgroundColor: string;
    activeScale: number;
    nextCount: number;
    nextScale: number;
    nextOpacity: number;
    spacing: number;
    prevCount: number;
    prevScale: number;
    prevOpacity: number;
    // Three small, independent refinements to the default (non-sheet) tile
    // renderer. Each is its own on/off switch and they compose freely — a
    // teacher can have all three, one, or none. All default off: they change
    // how the active tile reads, and an existing project's look shouldn't
    // shift under it because the app learned a new trick.
    durationFill: boolean;   // a wipe crosses the active tile over its recorded window
    activeCard: boolean;     // a card + ring behind the active tile, not just its size
    beatPulse: boolean;      // a pop and a hopping dot on each change
    // Round: identical melody at EQUAL spacing that LOOPS a marked phrase to a
    // unison finish (e.g. "Row, Row, Row Your Boat"). A cyclic form.
    roundEnabled: boolean;
    roundVoices: number;        // total voices including the leader (2-3)
    roundGap: number;           // seconds each following voice enters after the previous
    roundCountdown: boolean;    // show a beat countdown before each voice enters
    roundCountInBeats: number;  // beats to count (from the song's time signature)
    // Canon: a DIFFERENT musical form — the same melody simply fired later. Each
    // following voice enters at its OWN chosen point, sings the line ONCE, and it
    // ends. It does not loop and is not a round.
    canonEnabled: boolean;
    canonVoices: number;        // total voices including the leader (2-4)
    /**
     * Entry point of each FOLLOWING voice, as a 0-based leader tile index — the
     * tile the leader is on when that voice fires its own first tile.
     * canonEntries[0] is voice 2, [1] is voice 3, [2] is voice 4. -1 is no
     * entry: the voice's tile was removed (src/project/marks.ts), and it is left
     * out of the preview and the video until an entry is picked again.
     */
    canonEntries: number[];
    /**
     * Whether per-voice phrases are in play at all. Off (the default) every
     * following voice sings the whole line from the top — the plain canon, and
     * the only thing many songs need, especially one that just cycles round
     * until the voices land in unison. On, canonStarts/canonEnds decide what
     * each voice sings, chosen separately from when it comes in.
     *
     * Kept separate from the picks themselves so turning it off parks a phrase
     * setup rather than erasing it. Absent in older projects: those load with it
     * on if they carry any non-default phrase, off otherwise, so either way they
     * sound exactly as they did.
     */
    canonPhrasesEnabled: boolean;
    /**
     * First tile of the phrase each FOLLOWING voice sings, as a 0-based index
     * into its own line. Deliberately separate from canonEntries: that decides
     * WHEN a voice fires, this decides WHAT it sings at that moment, and the two
     * are not the same choice. canonStarts[0] is voice 2, [1] voice 3, [2] voice 4.
     * Absent in projects saved before per-voice phrases existed — those load as
     * 0, i.e. every voice starts at the first tile, the original behaviour.
     */
    canonStarts: number[];
    /**
     * Last tile of each following voice's sung phrase (0-based, inclusive).
     * -1 means sing on to the end of the song, which is the default.
     */
    canonEnds: number[];
    /**
     * Tail loop: a short phrase the voices repeat at the end so a canon can
     * finish in unison instead of each voice simply stopping when it runs out
     * of line. 0-based tile indices into the reading order; -1 = no loop.
     */
    canonLoopStart: number;
    canonLoopEnd: number;
    /**
     * How many times the LEADER repeats that phrase. 0 = work it out
     * automatically, which is almost always what you want: a voice N tiles
     * behind needs exactly N tiles of vamp to catch up, so the count follows
     * from the tile offsets and the loop length rather than being guessed.
     * Following voices repeat proportionally fewer times, so every voice runs
     * out of music at the same moment.
     */
    canonLoopRepeats: number;
    /**
     * Optional unison finish. The ending loop alone leaves the voices where the
     * round put them — still a bar apart, each holding a different tile — so
     * they stop together without ever meeting. With this on, once every voice
     * has run out its share of the loop they all sing the phrase ONE more time
     * together, on the same tiles at the same moment, and end in unison.
     *
     * Off by default: plenty of canons are meant to peter out in their offset,
     * and this is a deliberate way to end, not a correction. Absent in older
     * projects, which load with it off and sound exactly as they did.
     */
    canonUnisonFinish: boolean;
    canonCountdown: boolean;    // show a beat countdown before each voice enters
    /**
     * Reduce animation for this video alone: "on" always, "off" never, "device" (or absent, as in every project saved
     * before it existed) as the device it plays on is set (src/ui/reduce-animation.ts). With it on nothing grows,
     * slides, fades or glides: the picture changes only at a tile change, a count-in beat or a duration-fill step.
     */
    reduceAnimation?: 'device' | 'on' | 'off';
    canonCountInBeats: number;  // beats to count (from the song's time signature)
    /**
     * Resolution of the EXPORTED video, as a key into EXPORT_SIZES ('720' |
     * '1080'). The on-screen preview is always 640x360; this only affects the
     * rendered file. Absent in projects saved before the setting existed, which
     * load as '720'.
     */
    exportRes: string;
    /**
     * @deprecated Superseded by presentationMode ('sheet'). Kept only so a
     * project saved before presentationMode existed can be migrated —
     * normalizePresentationMode() reads it once, then presentationMode is the
     * only field anything else looks at. Do not use in new logic. It is true
     * for the sheet and for the lanes, so a build that does not know the lanes
     * shows a tune saved in them as its sheet.
     */
    sheetMode: boolean;
    /**
     * How the symbols are shown. 'conveyor' is the original tiles-slide-across
     * view; the rest are full-frame alternatives, mutually exclusive with it and
     * with each other:
     *   'sheet'      — the whole songsheet, current tile glow-highlighted, that
     *                  scrolls down as the song plays ("Follow the sheet").
     *   'spotlight'  — one symbol, as large as the frame allows, nothing else.
     *   'phraseLine' — the current physical row of the songboard as a line,
     *                  lighting up left to right as it's sung.
     *   'nowNext'    — a large NOW panel and a smaller NEXT panel, captioned.
     *   'vertical'   — the conveyor turned ninety degrees: symbols rise past a
     *                  fixed mark instead of sliding across one.
     *   'lanes'      — a tune written on the stave three ways at once, in rows:
     *                  its rhythm cards, its stave and its bells (src/lanes/).
     *   'lanesGrid'  — the same three lanes in a 2 x 2 grid, the fourth square
     *                  naming the tune.
     * Absent in projects saved before it existed; normalizePresentationMode()
     * derives it from the legacy sheetMode boolean on load.
     */
    presentationMode: 'conveyor' | 'sheet' | 'spotlight' | 'phraseLine' | 'nowNext' | 'vertical' | 'lanes' | 'lanesGrid';
}

/**
 * How much of a masked tile is taken away. A Widgit tile is a picture with its
 * word underneath, and the two are worth removing separately — taking the word
 * away leaves a symbol to read, taking the symbol away leaves text to read, and
 * they are different skills.
 *
 *   'blank'     — background colour only: no picture, no word.
 *   'symbol'    — the picture stays, the word underneath is covered.
 *   'word'      — the word stays, the picture above it is covered.
 *   'alternate' — alternates symbol-only / word-only along the reading order.
 *
 * Named for what SURVIVES, not what is removed.
 */
export type ScaffoldMaskMode = 'blank' | 'symbol' | 'word' | 'alternate';

/**
 * Staged scaffold removal: progressively strip the tiles themselves back across
 * numbered, cumulative practice STAGES to support recall and independent
 * singing. Which tiles are affected at each stage lives on
 * SequenceStep.removalLevel; how much of an affected tile is taken away is the
 * stage's ScaffoldMaskMode. This holds the feature's configuration and the
 * transient preview/assignment UI state.
 *
 * Note on naming: the interface says "stage" throughout — "level" ranks a child
 * by what they cannot yet do, which is the wrong idea for a practice sequence.
 * The FIELD names below still say "level" because they are written into saved
 * project files; renaming them would strand every project already saved. Stored
 * name is historical, the user-facing word is "stage".
 */
export interface ScaffoldConfig {
    enabled: boolean;
    /** Number of configured levels (>=1). Levels are numbered 1..levelCount. */
    levelCount: number;
    /**
     * Mask mode per level — index 0 is level 1. Entries past the end (and files
     * saved before mask modes existed) read as 'blank', the original all-or-
     * nothing behaviour.
     */
    levelModes: ScaffoldMaskMode[];
    /**
     * Height of the word strip at the bottom of a tile, as a fraction of tile
     * height. Decides where the 'symbol'/'word' modes cut. Boards vary, so it is
     * adjustable; 0.3 suits a typical Widgit symbol-above-word tile.
     */
    wordBand: number;
    /**
     * The level currently "armed" for assignment at the Sync stage. 0 = no level
     * armed, so nav-strip taps keep their ordinary timeline-selection behaviour.
     * Transient UI state (not meaningful once you leave the Sync stage).
     */
    selectedAssignmentLevel: number;
    /**
     * Level shown in the preview / used by a normal single export. 0 = full
     * support (everything visible); N = show masking cumulative up to level N.
     */
    previewLevel: number;
    /** Whether the last export chose a single level or the progressive video. */
    exportMode: "single" | "progressive";
}

export interface GridConfig {
    contentThreshold: number;
    /** The grid of a board made from cards: how many go across its page and how many down, and the pages that run on. Left out where it is the first one (four and six) and none does. */
    board?: BoardKept;
}

/**
 * What an opened project's file says it was made from, kept so that saving it
 * again does not forget: the records of its boards and tracks (their sizes and
 * the names they had), the tracks it was timed against, and the file names the
 * older format listed.
 */
export interface ProjectOrigin {
    assets: AssetRecord[];
    audio: ModelAudio;
    names: SourceNames;
    /** The music a board made from cards was made with (format 0.2.1): its Audio panel and its tracks come back from it. */
    resources?: BoardResource[];
    /**
     * The entries under `definitions/` and `teaching/` of the package this project was opened from: kept as they came
     * and written back unchanged when it is saved as a package again (docs/project-format.md section 7.5, rule 6).
     */
    extras?: { path: string; kind: 'definition' | 'teaching'; data: Uint8Array }[];
}

export interface AppState {
    currentView: string;
    mode: string;
    songTitle: string;
    files: {
        images: File[];
        audioVocal: File | null;
        audioBacking: File | null;
        pdf: File | null;
    };
    pages: ProjectPage[];
    currentPageIndex: number;
    /** Canonical reading order across all pages (supports revisits & repeats). */
    globalSequence: SequenceStep[];
    /** The next number each kind of id will be given. Only ever increases, so an id is never reused. */
    ids: { tile: number; occurrence: number };
    /** What a project that was opened from a file says it was made from. Empty for one made here. */
    origin: ProjectOrigin;
    /** The backing track's place against the full track, once one has been accepted (src/project/alignment.ts). */
    alignment: ModelAlignment | null;
    /** The versions of the song a teacher has made beyond its two tracks: the Reduced vocal (src/project/versions.ts). */
    versions: ModelVersions | null;
    /** Round loop section defined at the Sync stage, by flat tile index (-1 = unset). */
    round: { start: number; end: number };
    /**
     * Derived, sequence-expanded flat list — NOT a second copy of the page
     * tiles. Rebuilt from pages[].symbols + the reading order: one entry per
     * reading-order step (so a repeated tile yields multiple independent
     * entries, each carrying its own imageSrc crop and startTime/endTime).
     * This is the timing/playback representation; treat pages[].symbols as the
     * source of truth and rebuild this, don't hand-edit it.
     */
    symbols: SymbolTile[];
    isRecordingSync: boolean;
    currentSyncIndex: number;
    audioBuffer: AudioBuffer | null;
    gridConfig: GridConfig;
    styleConfig: StyleConfig;
    /** Staged scaffold removal configuration + transient preview/assignment state. */
    scaffold: ScaffoldConfig;
    interaction: {
        isDragging: boolean;
        dragStart: { x: number; y: number };
        selectedIndices: Set<number>;
        initialSelection: Set<number>;
        dragAction: string;
        zoomLevel: number;
        marqueeStart: { x: number; y: number };
        marqueeCurrent: { x: number; y: number };
        timelineZoom: number;
        timelineDragIndex: number;
        /** Whether the tile being dragged on the Sync timeline has moved since it was grabbed (its undo step is taken on release). */
        timelineMoved?: boolean;
        selectedSyncIndex: number;
        syncScrollX: number;
        lastTouchDistance: number;
        latencyOffset: number;
    };
    preview: {
        isPlaying: boolean;
        animationId: number;
        startTime: number;
        // The tiles' pictures the preview and the exports draw are not here: they are derivatives, held in the
        // bounded image cache under each step's image key (index.tsx, "Tile pictures"; src/images).
    };
}

export interface ProjectSaveData {
    app: string;
    version: string;
    date: string;
    songTitle: string;
    mode: string;
    sourceFiles: {
        pdfName: string;
        imageNames: string[];
        audioVocalName: string;
        audioBackingName: string;
    };
    styleConfig: StyleConfig;
    gridConfig: GridConfig;
    /**
     * Staged scaffold removal configuration. Absent in files saved before the
     * feature existed — such files load with scaffold removal disabled.
     */
    scaffold?: ScaffoldConfig;
    latencyOffset: number;
    /**
     * The pipeline stage the project was on when saved (e.g. 'sync-view',
     * 'result-view'), so a reload can resume there instead of the first step.
     * Absent in files saved before this feature.
     */
    currentView?: string;
    /** Cross-page reading order. Absent in files saved before this feature. */
    globalSequence?: SequenceStep[];
    /**
     * The recorded sync, one entry per reading-order step, parallel to
     * globalSequence. Timings live on the DERIVED flat tile list, not on the
     * page tiles, so they have to be saved separately — page tiles carry
     * startTime/endTime fields that nothing ever writes to, and a save built
     * from those contains only zeros. Per occurrence, not per tile: a repeated
     * chorus symbol is one tile sung at several different moments.
     * Absent in files saved before this was fixed; those load untimed.
     */
    timings?: { st: number; et: number; dir?: string }[];
    /** Round loop section by tile index. Absent in older files. */
    round?: { start: number; end: number };
    pages: {
        pageIndex: number;
        width: number;
        height: number;
        symbols: {
            x: number;
            y: number;
            width: number;
            height: number;
            direction?: string;
            startTime?: number;
            endTime?: number;
            customImageBase64?: string; // Serialized base64 of customImage (runtime: SymbolTile.customImage)
        }[];
        /**
         * @deprecated Legacy per-page order, written for backward compatibility.
         * The canonical saved order is ProjectSaveData.globalSequence.
         */
        sequence: number[];
    }[];
}
