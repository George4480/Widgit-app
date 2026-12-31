import { saveAs } from "file-saver";
// @ts-ignore
import pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { SymbolTile, ProjectPage, AppState, ProjectOrigin, ProjectSaveData, SequenceStep, ScaffoldConfig, ScaffoldMaskMode, StyleConfig } from "./src/types";
import { inject as injectVercelAnalytics } from "@vercel/analytics";
import {
    hasWebCodecs, pickExportFormat, calibrateEncoder, renderFast, FastRenderCancelled, savedVideoNote, soundShape,
    type ExportFormat, type SoundShape, type VideoFileKind,
} from "./src/render";
import { detectTiles } from "./src/detect";
import { openPdf, PDF_PAGE_SCALE, pdfSourceId, type PdfReader } from "./src/runtime/pdf";
import { printedPage, type PageOrigin } from "./src/runtime/paper";
import { LANE_WASH, laneCardShape, laneCards, pictureInCard, ringColour } from "./src/runtime/lane-cards";
import { lengthWords, versionLength, type VersionLength } from "./src/runtime/video-length";
import { NO_SOUND, RecorderUnavailable, soundRuns, startRecorder } from "./src/runtime/recorder";
import { ExportFailure, exportMessage, type ExportAsked, type ExportMessage } from "./src/runtime/export-failure";
import { AssetStore, type StoredAsset } from "./src/assets";
import type { SetDoor } from "./src/workspace/open-made";
import {
    boardFilesOf, boardFitsPage, buildModel, draftFromSnapshot, emptyNames, idNumber, issueWarning, loadProject, loadReport, makeId, matchBoard,
    nameList, noneReadable, pageList, serialize, skippedNote, songNotice, toDraft, UNREADABLE_PICTURE, UNREADABLE_SONG,
    type Issue, type LoadReport, type PictureFacts, type SongFacts, type Track,
    type AppSnapshot, type AssetKind, type AssetRecord, type BoardFile, type BoardMatch, type BoardNeeds,
    type BoardPagePlan, type BoardSize, type LoadOutcome, type ModelAudio, type ProjectHost,
    type ProjectModel, type SourceNames, boardResourceOf, PRESENTATION_MODES, PRESENTATION_NAMES, sheetModeOf,
    PACKAGE_EXTENSION, PACKAGE_LIMITS, PackageTooLarge, fileSizeProblem, readPackage, sniffProjectFile, writePackage, type LoadContext,
    type PackageAsset, type PackageLimits, type PackageRead,
} from "./src/project";
import { pi } from "./src/ui/pictograms";
import { fitInside, resizeKeepingRatio, type Box } from "./src/geometry/keep-shape";
import { FIRST_GRID, gridOf, withGrid, type BoardGrid, type BoardKept } from "./src/geometry/board-grid";
import { BOARD_GRID, boardCells, firstFreeCell, nextFreeSlots, rowAcross, slotClearOf } from "./src/geometry/grid-slots";
import { ownPicturesSaid, unreadSaid } from "./src/teach/own-pictures";
import type { MakeDoor, MakerHistory } from "./src/workspace/make-door";
import { placeOf, withPart, type Place, type PlaceLink } from "./src/teach/place";
import { leaveEnsembleTab } from "./src/workspace/ensemble-tab";
import { ENSEMBLE_PICTURE, SECTION_PICTURES } from "./src/hub/section-pictures";
import { paintLitBox } from "./src/notation/stave-page";
import { boxOf as beatBoxOf, keyOfTune, layoutOf, tuneOf, type DrawnTune } from "./src/notation/stave-board";
import type { PitchDefinition } from "./src/music/pitch";
import { cardsOf, lanesOf, type Lanes } from "./src/teach/lanes";
import { boardLanes } from "./src/teach/board-lanes";
import { GridsTried, whichRunOn } from "./src/teach/lay-again";
import { readingOrder } from "./src/teach/reading-order";
import { LANES_STYLES, isLanesStyle, type LanesStyle } from "./src/lanes/layout";
import { drawLanes } from "./src/lanes/draw";
import { cardPicture, lanePicture, loadLanePictures } from "./src/lanes/pictures";
import { installOverlayLock } from "./src/ui/overlay-lock";
import { OPEN_CLASS } from './src/ui/overlay-lock';
import { VOICE_COLORS, voiceUi } from "./src/ui/voice-colours";
import { carryOverCalm, keepReduce, keptReduce, reduceOnDevice, resolveReduce } from "./src/ui/reduce-animation";
import {
    isMasked, tileMaskColor, drawContentMask, clearMaskColorCache,
    levelMaskMode, resolveMaskMode, clampWordBand,
    WORD_BAND_MIN, WORD_BAND_MAX, WORD_BAND_DEFAULT,
} from "./src/scaffold";
import {
    capScale, DerivativeCache, derivativeKey, MAX_PAGE_SIDE, PictureNames, PictureRegistry, planWithin, refsIn, sizeAtScale,
    sourceOfKey,
} from "./src/images";
import {
    clearedMarksNote, followCanon, followRound, placesAfterInsert, placesAfterMove, placesAfterRemoval, placesByIdentity,
    type ClearedMark, type PlaceMap,
} from "./src/project/marks";
import { LEGACY_GRID_DEFAULTS } from "./src/project/defaults";
import { alignmentHolds, alignmentMoves, alignmentOf, versionsOf, type ModelAlignment, type ModelVersions } from "./src/project";
import { copySource, sizeWithPageBox, type PageBox } from "./src/project";
import { setupSheetOffer, type SheetOffer } from "./src/ui/sheet-offer";
import type { AlignmentCheck } from "./src/audio/align";
import { sureCorrection } from "./src/audio/align-words";
import { alignInWorker, correctRecording, pcmOf } from "./src/runtime/align";
import { setupAlignPanel, type AlignPanel, type AlignView } from "./src/ui/align-panel";
import { correctedLength, moves as placeMoves } from "./src/audio/align-apply";
import { fileTag, reducedVocal, type Reduced, type VersionKind } from "./src/audio/versions";
import { mixRecording } from "./src/runtime/versions";
import { setupVersionsPanel, type VersionsPanel, type VersionsView } from "./src/ui/versions-panel";

// Vercel Web Analytics — collects anonymous page-view/visitor metrics once the
// app is served from Vercel (no-op in local dev).
injectVercelAnalytics();

// PDF.js, jsPDF and JSZip are the three heavyweights in here, and none of them
// is needed to open the app: PDF.js only when a PDF is actually imported (not
// for an image board or a reloaded project), and the other two only if you use
// one of the two board-export buttons. Fetching them on first use keeps the
// initial download to the app itself, which matters on a school connection.
// The worker stays a static `?url` import — that compiles to a string, not code.
// The legacy build: pdf.js's own build for browsers without its newest JavaScript (an older iPad's Safari among them).
let _pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") | null = null;
async function loadPdfjs() {
    if (!_pdfjs) {
        const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        lib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
        _pdfjs = lib;
    }
    return _pdfjs;
}

// Undo/Redo Stacks
const undoStack: string[] = [];
const redoStack: string[] = [];

// Every original a project may refer to (its board, its songs), held exactly as
// imported and found again by what it contains (src/assets).
const assetStore = new AssetStore();

// Staged scaffold removal: fresh defaults (feature off). Used for a new app
// session and as the backward-compatible fallback when loading a project or
// history snapshot saved before the feature existed.
const SCAFFOLD_MAX_LEVELS = 6;
function defaultScaffold(): ScaffoldConfig {
    return {
        enabled: false,
        levelCount: 3,
        // A default progression that means something musically: take the words
        // away first (the picture still carries the meaning), then the pictures
        // (the words still carry it), then the tile goes blank.
        levelModes: ['symbol', 'word', 'blank', 'blank', 'blank', 'blank'],
        wordBand: WORD_BAND_DEFAULT,
        selectedAssignmentLevel: 0,
        previewLevel: 0,
        exportMode: 'single',
    };
}
// Merge a persisted scaffold config over the defaults so older files (missing
// the field, or missing newer keys) keep sane values, and reset the transient
// UI bits that should never carry across a load.
function normalizeScaffold(saved: any): ScaffoldConfig {
    const hadScaffold = !!saved && typeof saved === 'object';
    const s = { ...defaultScaffold(), ...(hadScaffold ? saved : {}) };
    s.levelCount = Math.max(1, Math.min(SCAFFOLD_MAX_LEVELS, Math.round(s.levelCount) || 3));
    s.previewLevel = Math.max(0, Math.min(s.levelCount, Math.round(s.previewLevel) || 0));
    s.selectedAssignmentLevel = 0; // never resume in an armed assignment mode
    if (s.exportMode !== 'progressive') s.exportMode = 'single';
    // A project saved before mask modes existed blanked every masked tile. Keep
    // it looking as it was left rather than silently applying the new default
    // progression to somebody's finished work.
    if (hadScaffold && !Array.isArray((saved as any).levelModes)) {
        s.levelModes = Array(SCAFFOLD_MAX_LEVELS).fill('blank');
    }
    s.levelModes = Array.from({ length: SCAFFOLD_MAX_LEVELS },
        (_, i) => levelMaskMode(s.levelModes, i + 1));
    s.wordBand = clampWordBand(Number(s.wordBand));
    return s;
}

// The scaffold level currently being rendered. A normal preview/export uses the
// chosen previewLevel; the progressive export overrides it per section.
let scaffoldRenderLevelOverride: number | null = null;
function currentScaffoldLevel(): number {
    if (!appState.scaffold.enabled) return 0;
    if (scaffoldRenderLevelOverride !== null) return scaffoldRenderLevelOverride;
    return appState.scaffold.previewLevel || 0;
}

// Sync-stage playback speed (slow the song to place taps / the round loop).
let syncPlaybackRate = 1;

// Order-stage round-loop marking: when on, clicking a tile picks the loop
// start/end (as sequence positions) rather than jumping/appending.
let orderLoopMode = false;

// Order-stage insert mode: -1 = off (canvas taps append to the end); otherwise
// the sequence slot the next tapped tile is spliced into, downshifting every
// step after it. Advances by one after each insert so several missed tiles can
// be tapped in a row.
let orderInsertAt = -1;

// Object URL Memory Cleaner
const activeObjectUrls = new Set<string>();

function createLocalUrl(file: File | Blob): string {
    const url = URL.createObjectURL(file);
    activeObjectUrls.add(url);
    return url;
}

/** A project made here has no record of an earlier file. */
function emptyOrigin(): ProjectOrigin {
    return { assets: [], audio: {}, names: emptyNames() };
}

// Application State
const appState: AppState = {
    currentView: 'upload-view', // upload-view, loading-view, define-symbols-view, order-view, sync-view, result-view
    mode: 'karaoke', // 'karaoke' | 'board'
    songTitle: '', // Store song title
    files: {
        images: [] as File[],
        audioVocal: null as File | null,
        audioBacking: null as File | null,
        pdf: null as File | null
    },
    pages: [] as ProjectPage[],
    currentPageIndex: 0,
    globalSequence: [] as SequenceStep[], // Canonical cross-page reading order
    ids: { tile: 1, occurrence: 1 }, // Next ids to hand out (see ensureIds)
    origin: emptyOrigin(),           // What an opened project's file says it was made from
    alignment: null,                 // The backing track's place against the full track, once accepted
    versions: null,                  // The Reduced vocal version, once a teacher has made one
    round: { start: -1, end: -1 }, // Round loop section, by tile index (set at Sync stage)
    symbols: [] as SymbolTile[], // Flat list for Sync/Result
    isRecordingSync: false,
    currentSyncIndex: 0, // Used during recording
    audioBuffer: null as AudioBuffer | null, // Decoded audio for waveform
    gridConfig: {
        contentThreshold: 245
    },
    styleConfig: {
        backgroundColor: '#f0f8ff',
        activeScale: 1.1,
        nextCount: 2,
        nextScale: 0.7,
        nextOpacity: 0.7,
        // Tightened from 200 so that, combined with CONVEYOR_ANCHOR moving the
        // active tile off-centre, both configured "next" tiles (nextCount: 2)
        // fit fully in frame rather than the second one drawing off-canvas.
        // Existing saved projects keep whatever spacing they already have —
        // this only changes what a NEW project starts with.
        spacing: 150,
        prevCount: 1,
        prevScale: 0.7,
        prevOpacity: 0.4,
        durationFill: false,
        activeCard: false,
        beatPulse: false,
        roundEnabled: false,
        roundVoices: 2,
        roundGap: 4,
        roundCountdown: true,
        roundCountInBeats: 4,
        canonEnabled: false,
        canonVoices: 2,
        canonEntries: [2, 4, 6],
        canonPhrasesEnabled: false,
        canonStarts: [0, 0, 0],
        canonEnds: [-1, -1, -1],
        canonLoopStart: -1,
        canonLoopEnd: -1,
        canonLoopRepeats: 0,   // 0 = auto
        canonUnisonFinish: false,
        canonCountdown: true,
        exportRes: '720',
        canonCountInBeats: 4,
        sheetMode: false,
        presentationMode: 'conveyor'
    },
    scaffold: defaultScaffold(),
    interaction: {
        isDragging: false,
        dragStart: { x: 0, y: 0 },
        selectedIndices: new Set<number>(),
        initialSelection: new Set<number>(),
        dragAction: 'none', 
        zoomLevel: 1.0, 
        marqueeStart: { x: 0, y: 0 },
        marqueeCurrent: { x: 0, y: 0 },
        timelineZoom: 100, // pixels per second
        timelineDragIndex: -1,
        timelineMoved: false,
        selectedSyncIndex: -1, // Currently selected tile in timeline
        syncScrollX: 0, // TIME at left edge of timeline
        lastTouchDistance: 0, // For pinch zoom
        latencyOffset: 0.0 // Global playback offset
    },
    preview: {
        isPlaying: false,
        animationId: 0,
        startTime: 0,
    }
};

// DOM Elements
let dom = {} as any;

// Expose the live state for debugging/automated tests (read-only use). The
// codebase already parks _originalPageBackgrounds on window; same pattern.
(window as any).__seesong = appState;

// The canon's timing maths is the one part of the app that is pure arithmetic
// over the tile list, so it is worth being able to assert on directly rather
// than by eyeballing a rendered frame. Exposed for tests only — nothing in the
// app reads this.
(window as any).__detectTiles = detectTiles;   // exposed for automated tests
(window as any).__canonProbe = {
    tileOffset: (v: number) => canonTileOffset(v),
    entryTime: (v: number) => canonEntryTime(v),
    entryIndex: (v: number) => canonEntryIndex(v),
    hasEntry: (v: number) => canonHasEntry(v),
    pStart: (v: number) => canonPhraseStart(v),
    pEnd: (v: number) => canonPhraseEnd(v),
    voiceEnd: (v: number) => canonVoiceEndTime(v),
    voiceTileAt: (v: number, t: number) => canonVoiceTileAt(v, t),
    loopReps: (v: number) => canonLoopRepeatsFor(v),
    loopBounds: () => canonLoopBounds(),
    unisonOn: () => canonUnisonOn(),
    unisonStart: () => canonUnisonStartTime(),
    maxOffset: () => canonMaxOffset(),
    leadEnd: () => canonLeadEndTime(),
    timelineDuration: () => tileTimelineDuration(),
    normalize: () => normalizeCanonEntries(),
};

// Same idea for scaffold masking: which mode a level resolves to, and where the
// mask actually lands on a tile. `sample` draws one mask onto a scratch canvas
// over a known background and reports which rows it covered, so the split can be
// asserted rather than eyeballed. Tests only — nothing in the app reads this.
(window as any).__scaffoldProbe = {
    modeAt: (level: number, ordinal: number) => scaffoldMaskModeAt(level, ordinal),
    levelMode: (level: number) => levelMaskMode(appState.scaffold.levelModes, level),
    sample: (mode: any, band: number, size = 100) => {
        const cv = document.createElement('canvas');
        cv.width = size; cv.height = size;
        const cx = cv.getContext('2d') as CanvasRenderingContext2D;
        cx.fillStyle = '#000000';
        cx.fillRect(0, 0, size, size);
        drawContentMask(cx, '#ffffff', 0, 0, size, size, mode, band);
        const d = cx.getImageData(0, 0, size, size).data;
        const rows: number[] = [];
        for (let y = 0; y < size; y++) {
            const i = (y * size + Math.floor(size / 2)) * 4;
            if (d[i] > 200) rows.push(y);   // white => covered
        }
        return { first: rows.length ? rows[0] : -1, last: rows.length ? rows[rows.length - 1] : -1, count: rows.length };
    },
};

// Video-import tile finding. `tilesOn` runs the real detector over an image so a
// test can assert what a canon frame yields without driving the whole import UI;
// the rest are the pure helpers underneath. Tests only.
(window as any).__importProbe = {
    tilesOn: (dataUrl: string) => new Promise((resolve) => {
        const im = new Image();
        im.onload = () => resolve(detectFrameTiles(im));
        im.onerror = () => resolve(null);
        im.src = dataUrl;
    }),
    dropContainers: (boxes: any) => dropContainerBoxes(boxes),
    // Each stage of the frame detector, for diagnosing which one loses a tile.
    stages: (dataUrl: string) => new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
            const nw = im.naturalWidth, nh = im.naturalHeight;
            const w = Math.min(nw, FRAME_DETECT_W), h = Math.max(1, Math.round(nh * (w / nw)));
            const px = imagePixels(im, w, h);
            const mask = frameInkMask(px, w, h);
            let ink = 0;
            for (let i = 0; i < mask.length; i += 4) if (mask[i] < 128) ink++;
            const rawBoxes = detectBoxes(mask, w, h, 128);
            const split = splitStackedBoxes(mask, w, h, rawBoxes);
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            cv.getContext('2d')!.putImageData(new ImageData(mask, w, h), 0, 0);
            resolve({
                size: [w, h], inkFraction: +(ink / (w * h)).toFixed(3),
                rawBoxes: rawBoxes.map(b => [b.x, b.y, b.width, b.height]),
                afterSplit: split.map(b => [b.x, b.y, b.width, b.height]),
                maskUrl: cv.toDataURL('image/png'),
            });
        };
        im.onerror = () => resolve(null);
        im.src = dataUrl;
    }),
    match: (boxes: any, reference: any, previous: any) => matchFrameBox(boxes, reference, previous),
    // Paint one preview frame at time t and hand back the canvas as a PNG, so a
    // test can feed the app's own canon rendering straight into the detector.
    frameAt: (t: number) => { drawPreviewFrame(t); return dom.result.canvas.toDataURL('image/png'); },
    // Full-page video reconstruction: exposed piece by piece so a test can
    // check detection, clustering and highlight-scoring independently before
    // trusting the whole pipeline.
    looksFullPage: (boxes: any) => looksLikeFullPageBoard(boxes),
    countRows: (boxes: any) => countDistinctRows(boxes),
    clusterRegions: (frameBoxes: any) => clusterBoardRegions(frameBoxes),
    scoreRegions: (dataUrl: string, regions: any) => new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
            const nw = im.naturalWidth, nh = im.naturalHeight;
            const w = Math.min(nw, FRAME_DETECT_W), h = Math.max(1, Math.round(nh * (w / nw)));
            resolve(scoreFrameRegions(imagePixels(im, w, h), w, h, regions));
        };
        im.onerror = () => resolve(null);
        im.src = dataUrl;
    }),
    reconstructFullPage: (candidates: any, apply?: boolean) => reconstructFullPageProject(candidates, !!apply),
    // Presentation-mode helpers, exposed for tests to check the layout logic
    // directly rather than only inferring it from rendered pixels.
    phraseLines: () => computePhraseLines(),
};

// Test hooks (window.__seesongTest), only in a `--mode test` build. Every other
// build replaces MODE with a constant, so this branch and the module it imports
// are dropped from the bundle.
let markTestReady = () => {};
if (import.meta.env.MODE === 'test') {
    const ready = new Promise<void>((resolve) => { markTestReady = resolve; });
    import('./src/testing/hooks').then(({ installTestHooks }) => installTestHooks({
        ready, appState, assets: assetStore, undoStack, redoStack,
        tilePictures: {
            prepareAll: async () => { await Promise.all([...appState.symbols.map(prepareTile), lanePicturesReady()]); },
            images: () => appState.symbols.map((_, i) => tileImage(i)).filter((im): im is HTMLImageElement => !!im),
            ready: () => appState.symbols.filter((s) => { const k = tileKeyOf(s); return k !== null && tileRasters.has(k); }).length,
            keys: () => appState.symbols.map(tileKeyOf),
            held: () => tileRasters.keys(),
            shown: () => [...shownTileKeys],
            exporting: () => [...exportTileKeys],
            stats: () => tileRasters.stats(),
            imageOf: (key) => tileRasters.getSync(key)?.image,
            forget: () => forgetTilePictures(),
            undoPictures: () => undoPictures.size,
        },
        sharpPictures: {
            measure: (draw) => measureSharpPictures(draw),
            hold: async (needs) => {
                const held = await holdSharpPictures(needs as Map<string, { src: SharpSource; scale: number }>);
                heldSharpKeys.push(...held);
                return () => {
                    releaseSharpPictures(held);
                    heldSharpKeys = heldSharpKeys.filter((h) => !held.includes(h));
                    // As an export lets go of its pictures and PDFs when it ends, so a frame drawn here leaves nothing behind.
                    if (!heldSharpKeys.length) forgetSharpPictures();
                };
            },
            stats: () => ({ ...sharpPictures.stats(), held: heldSharpKeys.map((h) => h.key), downsized: sharpDownsized, pdfsOpen: sourcePdfs.size }),
            log: (on) => {
                const notes = sharpDrawLog ?? [];
                sharpDrawLog = on ? [] : null;
                return notes;
            },
        },
        alignment: {
            view: alignView,
            refresh: refreshAlignment,
            inForce: alignmentInForce,
            panel: () => alignPanel,
            forget: clearAlignCheck,
        },
        versions: {
            view: versionsView,
            panel: () => versionsPanel,
            sound: reducedVocalSound,
        },
        sheetOffer: () => sheetOffer,
        resultCanvas: () => dom.result.canvas,
        previewTime: () => dom.sync.audio.currentTime || 0,
        drawPreviewFrame, drawScaffoldTitleCard, tileTimelineDuration,
        beginHiResRender, endHiResRender, exportSize,
        exportBitrate: () => exportBitrate(false),
        exportBitrateFor,
        fullSound: () => (appState.audioBuffer && (appState.files.audioVocal || appState.files.audioBacking)
            ? soundShape(appState.audioBuffer) : null),
        getRenderLevelOverride: () => scaffoldRenderLevelOverride,
        setRenderLevelOverride: (level) => { scaffoldRenderLevelOverride = level; },
        setExportPathPin: (path) => {
            exportPathPin = path;
            if (path === null) fastPathVerdicts.clear();
        },
        setFrameNotes: (list) => { frameNotes = list; },
        setPackageLimits: (limits) => { packageLimits = limits ? { ...PACKAGE_LIMITS, ...limits } : PACKAGE_LIMITS; },
        setDoor: () => setDoor(++projectsBegun),
        ui: () => ({
            syncPlaybackRate, orderLoopMode, orderInsertAt, scaffoldLastTile,
            canonPickVoice, canonPhrasePicking, canonLoopPicking,
            defineScale: defineScale(), exporting: renderAbort !== null,
            /** An export's Reduce animation, decided at its start (null when nothing is being exported). */
            reduceFixed: exportReduce,
            videoFramesHeld: _videoCandidates.length + (_videoCroppedUrls?.length ?? 0),
        }),
    }));
}

// Allow hover-to-reveal affordances only on a device with NO touch at all.
//
// The obvious test, @media (hover: none), is not trustworthy: a phone set to
// "Request desktop site" reports hover:hover, which silently disabled the touch
// fallback and left a destructive × invisible but still tappable. Sniffing
// pointerType is no better — browsers emit compatibility mouse events after a
// touch. navigator.maxTouchPoints is the one signal desktop mode does not spoof:
// a phone still reports at least 1 in that mode.
//
// The test is deliberately asymmetric. A hidden control that still responds to
// taps is far worse than a control that is always shown, so anything with any
// touch capability — including a touchscreen laptop — keeps them visible.
function markPointerCapability() {
    if ((navigator.maxTouchPoints || 0) === 0) {
        document.documentElement.classList.add('pointer-mouse');
    }
}

function init() {
    markPointerCapability();
    installOverlayLock();
    // Map DOM elements
    dom = {
        global: {
            btnUndo: document.getElementById('btn-global-undo'),
            btnRedo: document.getElementById('btn-global-redo'),
            btnSave: document.getElementById('btn-global-save'),
            btnSavePackage: document.getElementById('btn-global-save-package'),
            btnLoad: document.getElementById('btn-global-load'),
            inputLoad: document.getElementById('input-global-load'),
            btnToggleMotion: document.getElementById('btn-toggle-reduced-motion'),
            btnHelp: document.getElementById('btn-global-help'),
            helpPanel: document.getElementById('global-help-panel'),
            btnExportManifest: document.getElementById('btn-export-manifest'),
        },
        views: {
            upload: document.getElementById('upload-view'),
            loading: document.getElementById('loading-view'),
            define: document.getElementById('define-symbols-view'),
            order: document.getElementById('order-view'),
            sync: document.getElementById('sync-view'),
            result: document.getElementById('result-view'),
        },
        upload: {
            dropZone: document.getElementById('unified-drop-zone'),
            btnBrowse: document.querySelector('.browse-btn'),
            btnGenerate: document.getElementById('generate-button'),
            btnCreateBoard: document.getElementById('btn-create-board'),
            btnClearUploads: document.getElementById('btn-clear-uploads'),
            statusSongboard: document.getElementById('status-songboard'),
            statusVocal: document.getElementById('status-vocal'),
            statusBacking: document.getElementById('status-backing'),
            cardSongboard: document.getElementById('card-songboard'),
            cardVocal: document.getElementById('card-vocal'),
            cardBacking: document.getElementById('card-backing'),
            listSongboard: document.getElementById('list-songboard'),
            listVocal: document.getElementById('list-vocal'),
            listBacking: document.getElementById('list-backing'),
            titleInput: document.getElementById('input-song-title')
        },
        define: {
            canvasContainer: document.getElementById('define-canvas-container'),
            canvas: document.getElementById('define-canvas') as HTMLCanvasElement,
            ctx: (document.getElementById('define-canvas') as HTMLCanvasElement)?.getContext('2d'),
            btnPrev: document.getElementById('btn-prev-page'),
            btnNext: document.getElementById('btn-next-page'),
            labelPage: document.getElementById('page-indicator'),
            btnClear: document.getElementById('btn-clear-page'),
            btnAuto: document.getElementById('btn-autocomplete-grid'),
            btnSelectColor: document.getElementById('btn-select-matching-color'),
            btnGoOrder: document.getElementById('btn-goto-order'),
            btnZoomIn: document.getElementById('btn-zoom-in'),
            btnZoomOut: document.getElementById('btn-zoom-out'),
            btnDelete: document.getElementById('btn-delete-symbol'),
            inputSensitivity: document.getElementById('grid-sensitivity'),
            labelSensitivity: document.getElementById('grid-sensitivity-val'),
            btnPanUp: document.getElementById('btn-pan-up'),
            btnPanDown: document.getElementById('btn-pan-down'),
            
            // Tools containers
            karaokeTools: document.getElementById('karaoke-tools'),
            boardTools: document.getElementById('board-tools'),
            btnAddTile: document.getElementById('btn-add-tile'),
            btnDownloadPdf: document.getElementById('btn-download-pdf'),
            btnDownloadZip: document.getElementById('btn-download-zip'),

            // Add-your-own-image
            btnUploadSymbol: document.getElementById('btn-upload-symbol'),
            inputUploadSymbol: document.getElementById('input-upload-symbol'),
        },
        order: {
            canvasContainer: document.getElementById('order-canvas-container'),
            canvas: document.getElementById('order-canvas') as HTMLCanvasElement,
            ctx: (document.getElementById('order-canvas') as HTMLCanvasElement)?.getContext('2d'),
            btnPrev: document.getElementById('btn-order-prev-page'),
            btnNext: document.getElementById('btn-order-next-page'),
            labelPage: document.getElementById('order-page-indicator'),
            btnAuto: document.getElementById('btn-auto-order'),
            btnReset: document.getElementById('btn-reset-order'),
            btnBack: document.getElementById('btn-back-to-define'),
            btnFinish: document.getElementById('btn-finish-order'),
            btnPanUp: document.getElementById('btn-order-pan-up'),
            btnPanDown: document.getElementById('btn-order-pan-down'),
            sequenceStrip: document.getElementById('order-sequence-strip'),
            btnLoopToggle: document.getElementById('btn-order-loop-toggle'),
            btnLoopClear: document.getElementById('btn-order-loop-clear'),
            loopHint: document.getElementById('order-loop-hint'),
            insertHint: document.getElementById('order-insert-hint'),
            audio: document.getElementById('order-audio-player') as HTMLAudioElement
        },
        sync: {
            containerFineTuning: document.getElementById('sync-fine-tuning'),
            visualCue: document.getElementById('sync-visual-cue'),
            timelineContainer: document.getElementById('sync-timeline-container'),
            timelineCanvas: document.getElementById('sync-timeline-canvas') as HTMLCanvasElement,
            btnRecord: document.getElementById('record-tap-button'),
            audio: document.getElementById('sync-audio-player') as HTMLAudioElement,
            labelProgress: document.getElementById('sync-progress-text'),
            btnReset: document.getElementById('reset-sync-button'),
            btnBack: document.getElementById('back-to-order-from-sync'),
            btnFinish: document.getElementById('btn-finish-sync'),
            btnZoomIn: document.getElementById('btn-sync-zoom-in'),
            btnZoomOut: document.getElementById('btn-sync-zoom-out'),
            imgCurrent: document.getElementById('sync-img-current') as HTMLImageElement,
            imgNext: document.getElementById('sync-img-next') as HTMLImageElement,
            // Symbol Nav Strip
            navStrip: document.getElementById('symbol-nav-strip'),
            // Timeline Tools
            btnTlPrev: document.getElementById('btn-tl-prev'),
            btnTlNext: document.getElementById('btn-tl-next'),
            btnNudgeLBack: document.getElementById('btn-tl-nudge-l-back'),
            btnNudgeSBack: document.getElementById('btn-tl-nudge-s-back'),
            btnNudgeSFwd: document.getElementById('btn-tl-nudge-s-fwd'),
            btnNudgeLFwd: document.getElementById('btn-tl-nudge-l-fwd'),
            labelTlSelected: document.getElementById('tl-selected-info'),
            // Direction Input
            containerProp: document.getElementById('sync-symbol-properties'),
            inputDirection: document.getElementById('input-sync-direction'),
            // Round loop controls
            btnRoundStart: document.getElementById('btn-round-set-start'),
            btnRoundEnd: document.getElementById('btn-round-set-end'),
            btnRoundClear: document.getElementById('btn-round-clear'),
            roundRangeLabel: document.getElementById('round-range-label'),
        },
        scaffold: {
            enabled: document.getElementById('scaffold-enabled') as HTMLInputElement,
            body: document.getElementById('scaffold-body'),
            levelButtons: document.getElementById('scaffold-level-buttons'),
            previewButtons: document.getElementById('scaffold-preview-buttons'),
            modeButtons: document.getElementById('scaffold-mode-buttons'),
            modeLevel: document.getElementById('scaffold-mode-level'),
            bandRow: document.getElementById('scaffold-band-row'),
            wordBand: document.getElementById('scaffold-word-band') as HTMLInputElement,
            bandValue: document.getElementById('scaffold-band-value'),
            addLevel: document.getElementById('scaffold-add-level') as HTMLButtonElement,
            applyMatching: document.getElementById('scaffold-apply-matching'),
            clearLevel: document.getElementById('scaffold-clear-level'),
            clearAll: document.getElementById('scaffold-clear-all'),
            status: document.getElementById('scaffold-status'),
            resultStatus: document.getElementById('scaffold-result-status'),
            // Result-stage preview control (Preview & Export)
            resultEnabled: document.getElementById('scaffold-result-enabled') as HTMLInputElement,
            resultControls: document.getElementById('scaffold-result-controls'),
            resultDisabledNote: document.getElementById('scaffold-result-disabled'),
            resultPreviewButtons: document.getElementById('scaffold-result-preview-buttons'),
            resultModeButtons: document.getElementById('scaffold-result-mode-buttons'),
            resultModeLevel: document.getElementById('scaffold-result-mode-level'),
            resultBandRow: document.getElementById('scaffold-result-band-row'),
            resultWordBand: document.getElementById('scaffold-result-word-band') as HTMLInputElement,
            resultBandValue: document.getElementById('scaffold-result-band-value'),
            btnProgressive: document.getElementById('btn-export-progressive'),
            stagePicker: document.getElementById('stage-export-picker'),
            stageExportNote: document.getElementById('stage-export-note'),
            btnExportStages: document.getElementById('btn-export-stages'),
        },
        result: {
            canvas: document.getElementById('preview-canvas') as HTMLCanvasElement,
            btnPlay: document.getElementById('btn-play-preview'),
            btnPause: document.getElementById('btn-pause-preview'),
            btnRewind: document.getElementById('btn-rewind-preview'),
            scrubber: document.getElementById('preview-scrubber') as HTMLInputElement,
            timeLabel: document.getElementById('preview-time'),
            btnToggleSettings: document.getElementById('btn-toggle-settings'),
            settingsPanel: document.getElementById('visual-settings-details') as HTMLDetailsElement,
            btnDownloadFull: document.getElementById('download-full-mix'),
            btnDownloadBacking: document.getElementById('download-backing'),
            btnBack: document.getElementById('back-to-sync-from-result'),
            btnReset: document.getElementById('reset-button'),
            // Latency Slider (Moved to Result View)
            latencySlider: document.getElementById('latency-slider'),
            latencyVal: document.getElementById('latency-val'),
            latencyWay: document.getElementById('latency-way'),
            // Style Controls
            styleBg: document.getElementById('style-bg-color'),
            styleActiveScale: document.getElementById('style-active-scale'),
            styleNextScale: document.getElementById('style-next-scale'),
            styleNextOpacity: document.getElementById('style-next-opacity'),
            stylePrevScale: document.getElementById('style-prev-scale'),
            stylePrevOpacity: document.getElementById('style-prev-opacity'),
            styleSpacing: document.getElementById('style-spacing'),
            styleDurationFill: document.getElementById('style-duration-fill'),
            styleActiveCard: document.getElementById('style-active-card'),
            styleBeatPulse: document.getElementById('style-beat-pulse'),
            styleReduceAnimation: document.getElementById('style-reduce-animation'),
            // Round feature (equal spacing, loops to a unison finish).
            styleRoundEnabled: document.getElementById('style-round-enabled'),
            styleRoundGap: document.getElementById('style-round-gap'),
            styleRoundCountdown: document.getElementById('style-round-countdown'),
            styleRoundCountin: document.getElementById('style-round-countin'),
            roundCountinItem: document.getElementById('round-countin-item'),
            roundSettings: document.getElementById('round-settings'),
            roundStatus: document.getElementById('round-status'),
            roundActions: document.getElementById('round-actions'),
            roundPicker: document.getElementById('round-picker'),
            roundPickStrip: document.getElementById('round-pick-strip'),
            btnRoundPreviewEntry: document.getElementById('btn-round-preview-entry'),
            btnRoundPickClear: document.getElementById('btn-round-pick-clear'),
            // Canon feature (same melody fired later, own entry points, no loop).
            styleCanonEnabled: document.getElementById('style-canon-enabled'),
            canonPicker: document.getElementById('canon-picker'),
            canonVoiceButtons: document.getElementById('canon-voice-buttons'),
            canonPickStrip: document.getElementById('canon-pick-strip'),
            styleCanonPhrases: document.getElementById('style-canon-phrases') as HTMLInputElement,
            canonPhraseBlock: document.getElementById('canon-phrase-block'),
            canonPhraseStrip: document.getElementById('canon-phrase-strip'),
            canonLoopStrip: document.getElementById('canon-loop-strip'),
            styleCanonUnison: document.getElementById('style-canon-unison') as HTMLInputElement,
            canonLoopStatus: document.getElementById('canon-loop-status'),
            styleCanonCountdown: document.getElementById('style-canon-countdown'),
            styleCanonCountin: document.getElementById('style-canon-countin'),
            canonCountinItem: document.getElementById('canon-countin-item'),
            canonSettings: document.getElementById('canon-settings'),
            canonStatus: document.getElementById('canon-status'),
            canonActions: document.getElementById('canon-actions'),
            btnCanonPreviewEntry: document.getElementById('btn-canon-preview-entry')
        },
        rendering: {
            overlay: document.getElementById('rendering-overlay'),
            progressText: document.getElementById('rendering-progress-text'),
            title: document.getElementById('rendering-title'),
            progress: document.getElementById('rendering-progress'),
            progressBar: document.getElementById('rendering-progress-bar'),
            eta: document.getElementById('rendering-eta'),
            status: document.getElementById('rendering-status'),
            btnCancel: document.getElementById('btn-cancel-render'),
        },
        loadingMessage: document.getElementById('loading-message'),
        errorBox: document.getElementById('error-box')
    };

    setupEventListeners();
    openRequestedMake();
    if (import.meta.env.MODE === 'test') markTestReady();
}

function setupEventListeners() {
    document.getElementById('btn-marks-note-close')?.addEventListener('click', hideMarksNote);
    // --- Workflow Stepper (jump back to completed steps) ---
    document.querySelectorAll('#progress-stepper .stepper-step').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = (btn as HTMLElement).dataset.stepView;
            if (target && !(btn as HTMLButtonElement).disabled) switchView(target);
        });
    });

    // --- Where this page is: its name, the way back that can be seen, and across to Resources ---
    showPlace(placeOf(makeVariant));

    // --- The logo: back to the start menu, on a double-click ---
    // A link to the site's root, followed on a double-click (or double tap) so that a stray click on the logo never takes
    // anyone away from their work; a single click does nothing. Enter on the focused logo follows it too, since a
    // keyboard has no double-click. Leaving the page closes the project, so with work open (a board with tiles, or files
    // chosen on the Upload view) it asks first, as Start Over does. A click that opens a new tab or window is the
    // browser's own: it leaves this page as it is.
    const brandHome = document.querySelector<HTMLAnchorElement>('.app-bar .brand-home');
    const goHome = () => {
        if (brandHome) leaveFor(brandHome.href, 'the start menu', { title: 'Go back to the start menu?', confirm: 'Go to the start menu' }, brandHome);
    };
    brandHome?.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (e.detail === 0) goHome();   // Enter on the focused logo: a keyboard's way to follow it
    });
    brandHome?.addEventListener('dblclick', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        goHome();
    });

    // --- Every other link that leaves the page ---
    // The other kind of card in Create, and any link to another page, closes the project too, so with work open it asks
    // first, as the logo does (KD104). A link says where it goes in `data-leave`, or by its own words.
    document.addEventListener('click', (e) => {
        const a = leavingLink(e);
        if (!a || a === brandHome || !workOnPage()) return;
        e.preventDefault();
        leaveFor(a.href, a.dataset.leave || (a.textContent ?? '').trim().replace(/\s+/g, ' '), undefined, a);
    });

    // --- A part of a piece, changed here: opening another project in its place asks first ---
    // A project opened takes the part's place, and what was changed in the part is gone. Heard before the button's own
    // listener, which opens the chooser: that follows a yes.
    dom.global?.btnLoad.addEventListener('click', (e) => {
        const lost = partOnPage?.losing() ?? null;
        if (lost === null) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        showConfirm({
            title: 'Open another project?', message: escapeHtml(lost), confirmText: 'Open a project', cancelText: 'Stay here',
            danger: false, staying: true, onConfirm: triggerProjectLoad, from: e.currentTarget as HTMLElement, onCancel: nextTabGoesToWork,
        });
    }, true);

    // --- Global Controls ---
    if (dom.global) {
        dom.global.btnUndo.addEventListener('click', historyUndo);
        dom.global.btnRedo.addEventListener('click', historyRedo);
        // A double click saves once (KD94): its second click (a click's `detail` counts them) is not a second file.
        dom.global.btnSave.addEventListener('click', (e) => {
            if (e.detail > 1) return;
            confirmExport(saveProjectJson, { from: e.currentTarget as HTMLElement });
        });
        dom.global.btnSavePackage?.addEventListener('click', (e) => {
            if (e.detail > 1) return;
            confirmExport(savePackage, { from: e.currentTarget as HTMLElement });
        });
        dom.global.btnLoad.addEventListener('click', triggerProjectLoad);
        dom.global.inputLoad.addEventListener('change', handleProjectLoadFile);
        
        // Reduce animation, this device's setting (shared with Resources): the button switches it and says so; it is
        // kept in this browser, calms the page and every video that follows the device, and stops scripted smooth scrolls.
        dom.global.btnToggleMotion.addEventListener('click', () => {
            keepReduce(!reduceOnDevice());
            showReduceAnimation();
            if (!appState.preview.isPlaying) drawPreviewFrame(dom.sync.audio.currentTime || 0);
        });
        carryOverCalm();   // an old "Calm motion" chosen in Resources becomes this device's choice, once
        showReduceAnimation();
        // Until it is chosen here, the device's own setting decides, and it can change while the page is open.
        try {
            matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
                if (keptReduce() !== null) return;
                showReduceAnimation();
                if (!appState.preview.isPlaying) drawPreviewFrame(dom.sync.audio.currentTime || 0);
            });
        } catch { /* no media queries: the choice kept here decides */ }
        
        dom.global.btnHelp.addEventListener('click', () => {
            const panel = dom.global.helpPanel;
            const isHidden = panel.style.display === 'none';
            panel.style.display = isHidden ? 'block' : 'none';
            dom.global.btnHelp.style.backgroundColor = isHidden ? 'var(--primary)' : 'var(--primary-soft)';
            dom.global.btnHelp.style.color = isHidden ? '#fff' : 'var(--primary-text)';
        });

        dom.global.btnExportManifest.addEventListener('click', (e) => {
            if (e.detail > 1) return;   // once for a double click, as Save is (KD94)
            confirmExport(exportProjectManifest, { from: e.currentTarget as HTMLElement });
        });
    }

    // --- Upload View ---
    const triggerUpload = () => {
        // Create a new input on each click to prevent iOS/Safari file invalidation
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = 'audio/*,.mp3,.wav,application/pdf,.pdf,image/*';
        input.style.display = 'none';
        document.body.appendChild(input);
        
        input.addEventListener('change', (e: Event) => {
            handleFiles((e.target as HTMLInputElement).files);
            document.body.removeChild(input); // Cleanup
        });
        input.click();
    };

    dom.upload.dropZone.addEventListener('click', (e: Event) => {
        // Only trigger if we aren't clicking labels or inputs explicitly
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
            triggerUpload();
        }
    });
    dom.upload.btnBrowse.addEventListener('click', (e: Event) => {
        e.stopPropagation();
        triggerUpload();
    });
    dom.upload.dropZone.addEventListener('dragover', (e: DragEvent) => { e.preventDefault(); dom.upload.dropZone.classList.add('drag-over'); });
    dom.upload.dropZone.addEventListener('dragleave', (e: DragEvent) => { e.preventDefault(); dom.upload.dropZone.classList.remove('drag-over'); });
    dom.upload.dropZone.addEventListener('drop', (e: DragEvent) => {
        e.preventDefault();
        dom.upload.dropZone.classList.remove('drag-over');
        handleFiles(e.dataTransfer?.files);
    });
    // A board dropped on any project stage offers it as the board of the open
    // project. (Dropped anywhere else, a file would make the browser open it and
    // leave the app.) Only a drag that carries files is taken: reordering steps
    // in the Order strip drags the page's own elements.
    const carriesFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    for (const stage of [dom.views.define, dom.views.order, dom.views.sync, dom.views.result]) {
        const allow = (e: DragEvent) => {
            if (!carriesFiles(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        };
        stage.addEventListener('dragenter', allow);
        stage.addEventListener('dragover', allow);
        stage.addEventListener('drop', (e: DragEvent) => {
            if (!carriesFiles(e)) return;
            e.preventDefault();
            void handleBoardDrop(Array.from(e.dataTransfer!.files));
        });
    }
    // Anywhere else (the app bar, the Upload view away from its drop zone, the overlays) the
    // browser would open a dropped file in this tab, leaving the app and the open project for
    // the file. A part of the page that takes a drag says so by cancelling it, and it has
    // already done that by the time the event reaches the window; every other drag that
    // carries files is cancelled here, with the "not allowed" cursor. A file input is left
    // to take a file dropped on it.
    const refuseFiles = (e: DragEvent) => {
        if (!carriesFiles(e) || e.defaultPrevented) return;
        if ((e.target as Element | null)?.closest?.('input[type="file"]')) return;
        e.preventDefault();
        if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuseFiles);
    window.addEventListener('drop', refuseFiles);
    dom.upload.titleInput.addEventListener('input', (e: Event) => {
        appState.songTitle = (e.target as HTMLInputElement).value;
    });
    dom.upload.titleInput.addEventListener('change', commitEdit);   // a new title is an undo step, taken as the field is left
    dom.upload.btnGenerate.addEventListener('click', () => {
        // A PDF that keeps artwork outside its pages: the teacher is asked which to use first, and no answer is no project.
        const pdf = appState.files.pdf;
        if (pdf && sheetOffer) sheetOffer.beforeStart(pdf, (pageBoxes) => void startProject(pageBoxes));
        else void startProject();
    });
    dom.upload.btnCreateBoard.addEventListener('click', startBoardMode);

    // Import from video
    const btnImportVideo = document.getElementById('btn-import-video');
    const inputVideo = document.getElementById('input-video-import') as HTMLInputElement;
    const cropPrev = document.getElementById('btn-crop-prev');
    const cropNext = document.getElementById('btn-crop-next');
    const cropSens = document.getElementById('crop-sensitivity') as HTMLInputElement | null;
    // Stepping frames keeps YOUR box and just re-detects, so you can check the
    // same crop against several tiles before committing to it.
    if (cropPrev) cropPrev.addEventListener('click', () => showCropFrame(_cropFrameIdx - 1, false));
    if (cropNext) cropNext.addEventListener('click', () => showCropFrame(_cropFrameIdx + 1, false));
    if (cropSens) {
        cropSens.value = String(appState.gridConfig.contentThreshold);
        cropSens.addEventListener('change', () => {
            appState.gridConfig.contentThreshold = parseInt(cropSens.value, 10);
            showCropFrame(_cropFrameIdx, true);   // re-detect and re-propose
        });
    }
    if (btnImportVideo && inputVideo) {
        btnImportVideo.addEventListener('click', () => inputVideo.click());
        inputVideo.addEventListener('change', (e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) handleVideoImport(f);
            inputVideo.value = '';
        });
    }
    document.getElementById('btn-video-cancel')?.addEventListener('click', () => {
        document.getElementById('video-picker-overlay')!.style.display = 'none';
    });
    document.getElementById('btn-video-create')?.addEventListener('click', createProjectFromVideoFrames);
    document.getElementById('btn-fullpage-manual')?.addEventListener('click', () => {
        document.getElementById('fullpage-picker-overlay')!.style.display = 'none';
        openManualVideoPicker();
    });
    document.getElementById('btn-fullpage-reconstruct')?.addEventListener('click', async () => {
        const btn = document.getElementById('btn-fullpage-reconstruct') as HTMLButtonElement;
        const manualBtn = document.getElementById('btn-fullpage-manual') as HTMLButtonElement;
        btn.disabled = true; manualBtn.disabled = true;
        btn.textContent = 'Reconstructing…';
        try {
            const result = await reconstructFullPageProject(_videoCandidates, true);
            if (!result) {
                alert("Couldn't work out the board from this video after all. Falling back to picking tiles by hand.");
                document.getElementById('fullpage-picker-overlay')!.style.display = 'none';
                openManualVideoPicker();
                return;
            }
            document.getElementById('fullpage-picker-overlay')!.style.display = 'none';
            releaseVideoFrames();
        } finally {
            btn.disabled = false; manualBtn.disabled = false;
            btn.textContent = 'Reconstruct automatically';
        }
    });
    // Tile-crop editor in the video picker.
    setupVideoCropEditor();
    document.getElementById('btn-crop-apply')?.addEventListener('click', applyVideoCrop);
    document.getElementById('btn-crop-reset')?.addEventListener('click', resetVideoCrop);
    dom.upload.btnClearUploads.addEventListener('click', () => {
        const f = appState.files;
        const hasFiles = !!f.pdf || f.images.length > 0 || !!f.audioVocal || !!f.audioBacking;
        if (!hasFiles) { resetUploads(); return; }
        showConfirm({
            title: '🗑️ Clear all uploads?',
            message: 'This removes every image, PDF and audio file you\'ve added so far. You\'ll need to upload them again.',
            confirmText: 'Clear uploads',
            onConfirm: resetUploads,
        });
    });
    
    // Assignment swapping logic
    const handleAudioCardClick = (type: 'vocal' | 'backing') => {
        const cardType = type === 'vocal' ? dom.upload.cardVocal : dom.upload.cardBacking;
        const cardOther = type === 'vocal' ? dom.upload.cardBacking : dom.upload.cardVocal;
        
        if (cardType.classList.contains('selected')) {
            cardType.classList.remove('selected'); // Deselect
        } else {
            // Select this one
            if (cardOther.classList.contains('selected')) {
                // Swap!
                const temp = appState.files.audioVocal;
                appState.files.audioVocal = appState.files.audioBacking;
                appState.files.audioBacking = temp;

                // Each card's line, and the list of names under it with the × that removes that song (KD02: the
                // lists were left as they were, so a name stood under the card it had left and its × removed the other).
                renderUploadedFilesList();
                cardOther.classList.remove('selected');
                // A correction was made for the backing track against the full track: with the two swapped it is of nothing.
                appState.alignment = null;
                clearAlignCheck();
                showAlignment();
            } else {
                cardType.classList.add('selected');
            }
        }
    };
    dom.upload.cardVocal.addEventListener('click', () => handleAudioCardClick('vocal'));
    dom.upload.cardBacking.addEventListener('click', () => handleAudioCardClick('backing'));


    // --- Define View ---
    dom.define.btnPrev.addEventListener('click', () => changePage(-1));
    dom.define.btnNext.addEventListener('click', () => changePage(1));
    // Wrapped: bound directly, the MouseEvent lands in runGridDetection's
    // pageIndex parameter and it returns without doing anything.
    dom.define.btnAuto.addEventListener('click', () => { runGridDetection(); saveHistoryState(); });
    document.getElementById('btn-keep-shape')?.addEventListener('click', toggleKeepShape);
    // The toggle sits over the tile in screen pixels, so it follows the canvas whenever the canvas or its container
    // changes size (a window resize, a rotated phone, the stage's layout settling), not only when the board is redrawn.
    if (typeof ResizeObserver !== 'undefined') {
        const follow = new ResizeObserver(() => positionKeepShapeToggle());
        follow.observe(dom.define.canvas);
        if (dom.define.canvasContainer) follow.observe(dom.define.canvasContainer);
    }
    dom.define.btnClear.addEventListener('click', () => {
        const page = appState.pages[appState.currentPageIndex];
        if (!page || page.symbols.length === 0) { clearCurrentPageSymbols(); return; }
        // A Create page's board has cards, and no ordering of its own to lose: it asks in its own words (src/teach/place.ts).
        const own = placeOf(makeVariant).words?.clear;
        showConfirm(own ? {
            title: own.title,
            message: escapeHtml(own.message(page.symbols.length)),
            confirmText: own.confirmText,
            onConfirm: clearCurrentPageSymbols,
        } : {
            title: '🗑️ Clear all tiles on this page?',
            message: `This removes all <strong>${page.symbols.length}</strong> tile(s) defined on this page, along with their ordering. This can't be undone.`,
            confirmText: 'Clear tiles',
            onConfirm: clearCurrentPageSymbols,
        });
    });
    dom.define.btnGoOrder.addEventListener('click', () => switchView('order-view'));
    document.getElementById('btn-add-page')?.addEventListener('click', () => { addBlankPage(); });
    dom.define.btnSelectColor.addEventListener('click', selectSimilarColors);
    dom.define.btnZoomIn.addEventListener('click', () => changeZoom(0.1));
    dom.define.btnZoomOut.addEventListener('click', () => changeZoom(-0.1));
    dom.define.btnDelete.addEventListener('click', deleteSelectedSymbols);
    dom.define.inputSensitivity.addEventListener('input', (e: Event) => {
        const val = parseInt((e.target as HTMLInputElement).value);
        appState.gridConfig.contentThreshold = val;
        dom.define.labelSensitivity.textContent = sensitivityLabel(val);
        runGridDetection(); // Auto re-detect on slider change
    });
    // Re-detection replaces the page's tiles and drops their ordering and any
    // scaffold stages with them; snapshot once per drag so Undo can recover.
    dom.define.inputSensitivity.addEventListener('change', () => saveHistoryState());
    dom.define.btnPanUp.addEventListener('click', () => dom.define.canvasContainer.scrollBy({top: -100, behavior: pageScroll()}));
    dom.define.btnPanDown.addEventListener('click', () => dom.define.canvasContainer.scrollBy({top: 100, behavior: pageScroll()}));
    
    // Board Mode Buttons
    dom.define.btnAddTile.addEventListener('click', addEmptyTile);
    dom.define.btnDownloadPdf.addEventListener('click', downloadBoardPdf);
    dom.define.btnDownloadZip.addEventListener('click', downloadBoardImages);

    // Add-your-own-image
    dom.define.btnUploadSymbol.addEventListener('click', () => dom.define.inputUploadSymbol.click());
    dom.define.inputUploadSymbol.addEventListener('change', (e: Event) => handleSymbolUpload((e.target as HTMLInputElement).files));


    // --- Order View ---
    dom.order.btnPrev.addEventListener('click', () => { changePage(-1); setupOrderView(); });
    dom.order.btnNext.addEventListener('click', () => { changePage(1); setupOrderView(); });
    dom.order.btnAuto.addEventListener('click', autoOrderPage);
    dom.order.btnReset.addEventListener('click', () => {
        const pageIdx = appState.currentPageIndex;
        const hasStepsHere = appState.globalSequence.some(s => s.page === pageIdx);
        if (!hasStepsHere) { resetOrderPage(); return; }
        showConfirm({
            title: '↩️ Clear this page from the order?',
            message: 'This removes only this page\'s tiles from the reading order. Steps on other pages and the tiles themselves are kept.',
            confirmText: 'Clear this page',
            onConfirm: resetOrderPage,
        });
    });
    dom.order.btnBack.addEventListener('click', () => switchView('define-symbols-view'));
    dom.order.btnFinish.addEventListener('click', () => {
        // Order edits made through the strip (insert / nudge / drag / remove)
        // mirror themselves into the flat tile list, so recorded timings
        // survive the round trip — continue silently. Only when the two have
        // drifted apart (e.g. tiles were redefined) does finishing rebuild the
        // list and wipe timings, which deserves a warning.
        const hasTimings = hasRecordedTimings();
        if (!hasTimings || flatIsCurrent()) { finishOrderingSymbols(); return; }
        showConfirm({
            title: '⏱️ Rebuild tiles and discard recorded timings?',
            message: 'You\'ve already recorded timings for this song. Continuing rebuilds the tile list from the current order and clears all recorded timings. Choose Cancel to keep your recording and return with the "Sync" step instead.',
            confirmText: 'Rebuild & discard timings',
            onConfirm: finishOrderingSymbols,
        });
    });
    dom.order.btnPanUp.addEventListener('click', () => dom.order.canvasContainer.scrollBy({top: -100, behavior: pageScroll()}));
    dom.order.btnPanDown.addEventListener('click', () => dom.order.canvasContainer.scrollBy({top: 100, behavior: pageScroll()}));
    dom.order.btnLoopToggle.addEventListener('click', toggleOrderLoopMode);
    dom.order.btnLoopClear.addEventListener('click', clearRoundLoop);


    // --- Sync View (Waveform) ---
    dom.sync.btnRecord.addEventListener('click', handleSyncTapAction); 
    dom.sync.btnReset.addEventListener('click', () => {
        const hasTimings = hasRecordedTimings();
        if (!hasTimings) { resetSync(); return; }
        showConfirm({
            title: '⏱️ Reset all recorded timings?',
            message: 'This erases every timing you\'ve recorded and fine-tuned for this song and returns you to the start of recording. Your tiles and their order are kept.',
            confirmText: 'Reset recording',
            onConfirm: () => {
                resetSync();
                // The recording starts over, so the focus goes on to what starts it and not back to Reset, which asked.
                // A focused control keeps Space and Enter in this view (KD18): on Reset the next Space would press Reset
                // again, to no effect, where it used to begin the next recording; on Record it begins it.
                dom.sync.btnRecord.focus({ preventScroll: true });
            },
        });
    });
    dom.sync.btnBack.addEventListener('click', () => switchView('order-view'));
    dom.sync.btnFinish.addEventListener('click', () => switchView('result-view'));
    dom.sync.btnZoomIn.addEventListener('click', () => { appState.interaction.timelineZoom += 20; drawSyncTimeline(); });
    dom.sync.btnZoomOut.addEventListener('click', () => { appState.interaction.timelineZoom = Math.max(20, appState.interaction.timelineZoom - 20); drawSyncTimeline(); });
    
    // Timeline Tools
    dom.sync.btnTlPrev.addEventListener('click', () => selectTimelineTile(-1));
    dom.sync.btnTlNext.addEventListener('click', () => selectTimelineTile(1));
    
    // Nudge Buttons (New)
    dom.sync.btnNudgeLBack.addEventListener('click', () => nudgeSelectedTile(-0.5));
    dom.sync.btnNudgeSBack.addEventListener('click', () => nudgeSelectedTile(-0.01));
    dom.sync.btnNudgeSFwd.addEventListener('click', () => nudgeSelectedTile(0.01));
    dom.sync.btnNudgeLFwd.addEventListener('click', () => nudgeSelectedTile(0.5));

    // Direction Input Listener
    dom.sync.inputDirection.addEventListener('input', (e: Event) => {
        const idx = appState.interaction.selectedSyncIndex;
        if (idx !== -1 && appState.symbols[idx]) {
            appState.symbols[idx].direction = (e.target as HTMLInputElement).value;
        }
    });

    // Playback speed (slow the song to place taps / the round loop precisely).
    document.querySelectorAll('#sync-speed-panel .speed-group button').forEach(btn => {
        btn.addEventListener('click', () => {
            syncPlaybackRate = parseFloat((btn as HTMLElement).dataset.speed || '1');
            document.querySelectorAll('#sync-speed-panel .speed-group button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            dom.sync.audio.playbackRate = syncPlaybackRate;
        });
    });

    // Musical Round: mark the looping section using the selected tile.
    dom.sync.btnRoundStart.addEventListener('click', () => setRoundMarker('start'));
    dom.sync.btnRoundEnd.addEventListener('click', () => setRoundMarker('end'));
    dom.sync.btnRoundClear.addEventListener('click', () => {
        appState.round = { start: -1, end: -1 };
        updateRoundUI(); drawSyncTimeline();
        commitEdit();
    });

    // Staged scaffold removal controls.
    if (dom.scaffold.enabled) dom.scaffold.enabled.addEventListener('change', (e: Event) => setScaffoldEnabled((e.target as HTMLInputElement).checked));
    if (dom.scaffold.resultEnabled) dom.scaffold.resultEnabled.addEventListener('change', (e: Event) => setScaffoldEnabled((e.target as HTMLInputElement).checked));
    if (dom.scaffold.addLevel) dom.scaffold.addLevel.addEventListener('click', addScaffoldLevel);
    if (dom.scaffold.applyMatching) dom.scaffold.applyMatching.addEventListener('click', applyScaffoldToMatching);
    if (dom.scaffold.clearLevel) dom.scaffold.clearLevel.addEventListener('click', clearScaffoldSelectedLevel);
    if (dom.scaffold.clearAll) dom.scaffold.clearAll.addEventListener('click', clearAllScaffold);
    [dom.scaffold.wordBand, dom.scaffold.resultWordBand].forEach(el => {
        if (!el) return;
        el.addEventListener('input', () => setScaffoldWordBand(Number(el.value) / 100));
        el.addEventListener('change', commitEdit);   // one drag is one undo step, taken as it is let go (KD41)
    });
    if (dom.scaffold.btnProgressive) dom.scaffold.btnProgressive.addEventListener('click', (e) => confirmExport(() => renderProgressiveVideo(), { video: true, from: e.currentTarget as HTMLElement }));
    if (dom.scaffold.btnExportStages) dom.scaffold.btnExportStages.addEventListener('click', (e) => confirmExport(() => renderStageVideos(), { video: true, from: e.currentTarget as HTMLElement }));
    if (dom.rendering.btnCancel) dom.rendering.btnCancel.addEventListener('click', () => {
        if (renderAbort) renderAbort.abort();
        else exportWaiting?.abort();
        renderStep('Cancelling…');
    });


    // --- Result View ---
    dom.result.btnBack.addEventListener('click', () => {
        // The Rhythm version has no Sync step: Back is the board the video was made from, with its tray.
        if (makeVariant !== null) { switchView('define-symbols-view'); setTimeout(() => { resizeCanvas(); drawCanvas(); }, 60); }
        else switchView('sync-view');
    });
    dom.result.btnReset.addEventListener('click', () => {
        // A Create page has a board or a tune, and no song or recorded timings: it asks in its own words (src/teach/place.ts).
        const own = placeHere().words?.startOver;
        showConfirm({
            title: own?.title ?? '🔄 Start a completely new project?',
            message: own ? escapeHtml(own.message) : 'This discards your current song — all tiles, ordering and recorded timings — and reloads the app from scratch. Make sure you\'ve exported or saved anything you want to keep first.',
            confirmText: 'Start over',
            onConfirm: () => leaveNow(() => window.location.reload()),
        });
    });
    dom.result.btnPlay.addEventListener('click', playPreview);
    dom.result.btnPause.addEventListener('click', pausePreview);
    dom.result.btnRewind.addEventListener('click', rewindPreview);

    // Scrubber: drag to seek anywhere in the song (0..1000 maps to 0..duration).
    if (dom.result.scrubber) {
        dom.result.scrubber.addEventListener('input', (e: Event) => {
            const dur = dom.sync.audio.duration || 0;
            if (!dur) return;
            const frac = parseInt((e.target as HTMLInputElement).value) / 1000;
            pausePreview();
            dom.sync.audio.currentTime = frac * dur;
            drawPreviewFrame(dom.sync.audio.currentTime);
            updatePreviewTransport();
        });
    }

    // 🎨 rail button opens and shuts the visual settings: one drop-down and the group chosen from it (setupStylePicker).
    if (dom.result.btnToggleSettings && dom.result.settingsPanel) {
        const showStyleButton = () => {
            const open = dom.result.settingsPanel.open;
            dom.result.btnToggleSettings.classList.toggle('is-active', open);
            dom.result.btnToggleSettings.setAttribute('aria-expanded', String(open));
        };
        dom.result.btnToggleSettings.addEventListener('click', () => {
            dom.result.settingsPanel.open = !dom.result.settingsPanel.open;
            // The audio panel (boards made from cards) takes the same place, so only one of the two is open.
            const audioPanel = document.getElementById('audio-settings-details') as HTMLDetailsElement | null;
            if (dom.result.settingsPanel.open && audioPanel?.open) audioPanel.open = false;
            showStyleButton();
        });
        // Keep the button's state in step if the panel is opened or shut any other way.
        dom.result.settingsPanel.addEventListener('toggle', showStyleButton);
        setupStylePicker();
    }
    dom.result.btnDownloadFull.addEventListener('click', (e) => confirmExport(() => renderVideo('full'), { video: true, from: e.currentTarget as HTMLElement }));
    dom.result.btnDownloadBacking.addEventListener('click', (e) => confirmExport(() => renderVideo('backing'), { video: true, from: e.currentTarget as HTMLElement }));
    // Latency Slider (Global Correction)
    dom.result.latencySlider.addEventListener('input', (e: Event) => {
        const val = parseInt((e.target as HTMLInputElement).value);
        appState.interaction.latencyOffset = val / 1000;
        showLatency();
        if (!appState.preview.isPlaying) drawPreviewFrame(dom.sync.audio.currentTime);
    });
    if (document.getElementById('align-strip')) {
        alignPanel = setupAlignPanel({ view: alignView, accept: (next) => acceptAlignment(next), decode: decodeBothTracks }, document);
    }
    if (document.getElementById('sheet-panel')) {
        sheetOffer = setupSheetOffer({ pdf: () => appState.files.pdf, open: openPdfFile, canvas: pageCanvas }, document);
    }
    if (document.getElementById('versions-panel')) {
        versionsPanel = setupVersionsPanel({
            view: versionsView,
            accept: acceptVersions,
            decode: decodeBothTracks,
            exportVideo: () => confirmExport(() => renderVideo('reduced'), { video: true }),
            quiet: pausePreview,
        }, document);
    }

    // Style Inputs
    const updateStyle = () => {
        formatStyleBadges();
        appState.styleConfig.backgroundColor = dom.result.styleBg.value;
        appState.styleConfig.activeScale = parseFloat(dom.result.styleActiveScale.value);
        appState.styleConfig.nextCount = segGet('nextCount');
        appState.styleConfig.nextScale = parseFloat(dom.result.styleNextScale.value);
        appState.styleConfig.nextOpacity = parseFloat(dom.result.styleNextOpacity.value);
        appState.styleConfig.prevCount = segGet('prevCount');
        appState.styleConfig.prevScale = parseFloat(dom.result.stylePrevScale.value);
        appState.styleConfig.prevOpacity = parseFloat(dom.result.stylePrevOpacity.value);
        appState.styleConfig.spacing = parseInt(dom.result.styleSpacing.value);
        appState.styleConfig.durationFill = (dom.result.styleDurationFill as HTMLInputElement).checked;
        appState.styleConfig.activeCard = (dom.result.styleActiveCard as HTMLInputElement).checked;
        appState.styleConfig.beatPulse = (dom.result.styleBeatPulse as HTMLInputElement).checked;
        // This video's Reduce animation: kept only when it is not "as this device is set", so a project that never
        // chooses saves as it always did.
        const reduceChoice = (dom.result.styleReduceAnimation as HTMLSelectElement | null)?.value;
        if (reduceChoice === 'on' || reduceChoice === 'off') appState.styleConfig.reduceAnimation = reduceChoice;
        else delete appState.styleConfig.reduceAnimation;
        // Round feature.
        appState.styleConfig.roundEnabled = (dom.result.styleRoundEnabled as HTMLInputElement).checked;
        appState.styleConfig.roundVoices = segGet('roundVoices') || 2;
        appState.styleConfig.roundGap = parseFloat(dom.result.styleRoundGap.value);
        appState.styleConfig.roundCountdown = (dom.result.styleRoundCountdown as HTMLInputElement).checked;
        appState.styleConfig.roundCountInBeats = parseInt((dom.result.styleRoundCountin as HTMLSelectElement).value) || 4;
        if (dom.result.roundCountinItem) {
            (dom.result.roundCountinItem as HTMLElement).style.opacity = appState.styleConfig.roundCountdown ? '1' : '0.45';
            (dom.result.styleRoundCountin as HTMLSelectElement).disabled = !appState.styleConfig.roundCountdown;
        }
        // Canon feature (separate). Entry points are picked by tapping tiles in
        // the canon picker strip (stored 0-based in canonEntries); here we only
        // read the toggle/voices and re-normalize the stored entries.
        appState.styleConfig.canonEnabled = (dom.result.styleCanonEnabled as HTMLInputElement).checked;
        appState.styleConfig.canonVoices = segGet('canonVoices') || 2;
        normalizeCanonEntries();
        appState.styleConfig.canonCountdown = (dom.result.styleCanonCountdown as HTMLInputElement).checked;
        appState.styleConfig.canonCountInBeats = parseInt((dom.result.styleCanonCountin as HTMLSelectElement).value) || 4;
        if (dom.result.canonCountinItem) {
            (dom.result.canonCountinItem as HTMLElement).style.opacity = appState.styleConfig.canonCountdown ? '1' : '0.45';
            (dom.result.styleCanonCountin as HTMLSelectElement).disabled = !appState.styleConfig.canonCountdown;
        }
        if (dom.result.styleCanonPhrases) {
            appState.styleConfig.canonPhrasesEnabled = (dom.result.styleCanonPhrases as HTMLInputElement).checked;
        }
        if (dom.result.styleCanonUnison) {
            appState.styleConfig.canonUnisonFinish = (dom.result.styleCanonUnison as HTMLInputElement).checked;
        }
        // The presentation picked, as the board can be shown (shownMode): a tune written on the stave as its sheet or in
        // lanes, the lanes for nothing else. The buttons show the project's own style on every view (KD99).
        appState.styleConfig.presentationMode = shownMode(PRESENTATION_MODES[segGet('displayMode')] || 'conveyor');
        appState.styleConfig.sheetMode = sheetModeOf(appState.styleConfig.presentationMode);
        // Export resolution only affects the rendered file, never the preview.
        appState.styleConfig.canonLoopRepeats = segGet('canonLoopRepeats');
        const res = segGet('exportRes');
        if (res) appState.styleConfig.exportRes = String(res);
        // Enable/disable each feature's sub-controls to match its own toggle.
        // The round-gap slider is also disabled while a loop phrase is marked,
        // because the marked phrase's length drives the entry gap then — a live
        // slider that does nothing would be misleading.
        const roundOn = appState.styleConfig.roundEnabled;
        (dom.result.styleRoundGap as HTMLInputElement).disabled = !roundOn || hasRoundLoop();
        if (dom.result.roundSettings) {
            dom.result.roundSettings.style.opacity = roundOn ? '1' : '0.5';
            dom.result.roundSettings.setAttribute('aria-disabled', roundOn ? 'false' : 'true');
        }
        const canonOn = appState.styleConfig.canonEnabled;
        if (dom.result.canonSettings) {
            dom.result.canonSettings.style.opacity = canonOn ? '1' : '0.5';
            dom.result.canonSettings.setAttribute('aria-disabled', canonOn ? 'false' : 'true');
        }
        updateCanonEntryUI();
        updateRoundCanonStatus();
        // Hide conveyor-only settings when following the sheet.
        dom.result.settingsPanel?.classList.toggle('sheet-active', appState.styleConfig.presentationMode !== 'conveyor');
        applyModeOptions(appState.styleConfig.presentationMode);
        syncStylePicker();   // the groups on offer changed with the mode
        if (!appState.preview.isPlaying) drawPreviewFrame(dom.sync.audio.currentTime);
    };

    // Wire the segmented pickers (tap a number to select it).
    document.querySelectorAll('.seg-group').forEach(group => {
        group.addEventListener('click', (e) => {
            const btn = (e.target as HTMLElement).closest('button');
            // A button not offered (a stave board's other presentations) is no pick, even where a click reaches its picture or name.
            if (!btn || btn.disabled || (group.parentElement?.closest('[aria-disabled="true"]'))) return;
            // A group that draws its buttons again as one is pressed (the stage pickers) has marked the pressed one
            // itself, and the button that was pressed is no longer in it: its highlight is left as drawn (KD23).
            if (group.contains(btn)) {
                group.querySelectorAll('button').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            }
            updateStyle();
            commitEdit();   // each pick is an undo step (KD70)
        });
    });

    dom.result.styleBg.addEventListener('input', updateStyle);
    dom.result.styleActiveScale.addEventListener('input', updateStyle);
    dom.result.styleNextScale.addEventListener('input', updateStyle);
    dom.result.styleNextOpacity.addEventListener('input', updateStyle);
    dom.result.stylePrevScale.addEventListener('input', updateStyle);
    dom.result.stylePrevOpacity.addEventListener('input', updateStyle);
    dom.result.styleSpacing.addEventListener('input', updateStyle);
    dom.result.styleDurationFill.addEventListener('change', updateStyle);
    dom.result.styleActiveCard.addEventListener('change', updateStyle);
    dom.result.styleBeatPulse.addEventListener('change', updateStyle);
    dom.result.styleReduceAnimation?.addEventListener('change', updateStyle);
    // Round and Canon are two different forms; only one can drive the video at a
    // time, so turning one on turns the other off.
    dom.result.styleRoundEnabled.addEventListener('change', () => {
        if ((dom.result.styleRoundEnabled as HTMLInputElement).checked) {
            (dom.result.styleCanonEnabled as HTMLInputElement).checked = false;
        }
        updateStyle();
    });
    dom.result.styleCanonEnabled.addEventListener('change', () => {
        if ((dom.result.styleCanonEnabled as HTMLInputElement).checked) {
            (dom.result.styleRoundEnabled as HTMLInputElement).checked = false;
        }
        updateStyle();
    });
    dom.result.styleRoundGap.addEventListener('input', updateStyle);
    dom.result.styleRoundCountdown.addEventListener('change', updateStyle);
    dom.result.styleRoundCountin.addEventListener('change', updateStyle);
    // Quick actions: hear a following voice's entry without playing the whole
    // song, and clear the loop phrase picked in the round strip.
    if (dom.result.btnRoundPreviewEntry) dom.result.btnRoundPreviewEntry.addEventListener('click', () => previewVoiceEntry('round'));
    if (dom.result.btnCanonPreviewEntry) dom.result.btnCanonPreviewEntry.addEventListener('click', () => previewVoiceEntry('canon'));
    const btnLoopClear = document.getElementById('btn-canon-loop-clear');
    if (btnLoopClear) btnLoopClear.addEventListener('click', clearCanonLoop);
    if (dom.result.btnRoundPickClear) dom.result.btnRoundPickClear.addEventListener('click', () => {
        appState.round = { start: -1, end: -1 };
        afterTriggerPointChange();
    });
    dom.result.styleCanonCountdown.addEventListener('change', updateStyle);
    // Per-voice phrases are an opt-in extra; toggling redraws the pickers and
    // the preview, since it changes what every following voice sings.
    if (dom.result.styleCanonUnison) {
        dom.result.styleCanonUnison.addEventListener('change', () => { updateStyle(); afterTriggerPointChange(); });
    }
    if (dom.result.styleCanonPhrases) {
        dom.result.styleCanonPhrases.addEventListener('change', () => {
            updateStyle();
            updateCanonEntryUI();
            refreshTriggerBadges();
            afterTriggerPointChange();
        });
    }
    dom.result.styleCanonCountin.addEventListener('change', updateStyle);

    // Reflect the current styleConfig onto every control (sliders + segments +
    // badges), so the panel always shows the real values — including on load.
    syncStyleControls();

    // Canvas Events
    setupCanvasInteractions();
    
    // An edit made with a control on the Sync or Result view (a slider let go, a switch, a list, the direction field)
    // takes its undo step as the control is let go (KD70). An event that changed nothing takes none.
    for (const view of [dom.views.sync, dom.views.result]) view?.addEventListener('change', commitEdit);

    // Global Keyboard
    window.addEventListener('keydown', (e) => {
        // While an export runs, no key changes the project or starts another (KD29): the page behind it is inert.
        // An open dialog has the keys: its buttons answer Enter and Space, and it closes on Escape (KD18).
        if (exportLocked() || dialogOpen()) return;
        const focus = document.activeElement;
        // Typing in a text field keeps every key for the field, its own undo included.
        if (isTextEntry(focus)) return;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            historyUndo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            historyRedo();
            return;
        }
        // A slider or a switch keeps the focus after it is used, so Undo and Redo pass it (KD50); its other keys are its
        // own, as they always were (Delete on a focused slider deletes no tile).
        if (focus instanceof HTMLInputElement) return;
        // Delete and Backspace take the selected tiles out from the editing surface alone: with the focus on the page
        // itself, where a click on a tile leaves it, or on one of the Refine Grid view's own controls. From a control
        // anywhere else (the bar, the guide) the key never alters the board (KD136).
        if (appState.currentView === 'define-symbols-view' && !makerHistory && (e.key === 'Delete' || e.key === 'Backspace')
            && (focus === document.body || dom.views.define.contains(focus))) {
            deleteSelectedSymbols();
        }
        if (appState.currentView === 'sync-view') {
            // [ and ] mark the round loop start/end — works while tapping too.
            if (e.key === '[') { e.preventDefault(); setRoundMarker('start'); return; }
            if (e.key === ']') { e.preventDefault(); setRoundMarker('end'); return; }
            if (e.key === ' ' || e.key === 'Enter') {
                // During a recording every press is a tap, wherever the focus is, taken as the key goes down. Otherwise
                // the key presses the button, tile or switch that has the focus, as it does anywhere else (KD18), and
                // only a press on the page itself starts a recording.
                if (appState.isRecordingSync || !isControl(focus)) {
                    e.preventDefault();
                    handleSyncTapAction();
                }
                return;
            }
            // Don't hijack arrows mid-recording (only tapping matters then).
            if (appState.isRecordingSync) return;

            const sel = appState.interaction.selectedSyncIndex;
            // Up / Down: move the selection between tiles.
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectTimelineTile(-1);
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectTimelineTile(1);
            // Left / Right: nudge the selected tile along the timeline
            // (earlier / later). Shift = coarse (0.5s), otherwise fine (0.01s).
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                if (sel === -1) selectTimelineTile(0);
                else nudgeSelectedTile(e.shiftKey ? -0.5 : -0.01);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                if (sel === -1) selectTimelineTile(0);
                else nudgeSelectedTile(e.shiftKey ? 0.5 : 0.01);
            }
        }
    });
}

/** Whether a dialog is open over the page: a confirmation, a warning or a video-import step (each a `.warning-modal-overlay`), or the report on a project that has opened. */
function dialogOpen(): boolean {
    if (document.querySelector('#rhythm-practice[open], #align-panel[open], #versions-panel[open], #sheet-panel[open]')) return true;
    for (const el of document.querySelectorAll<HTMLElement>('.warning-modal-overlay, .load-report-overlay, .export-message-overlay')) {
        if (el.isConnected && getComputedStyle(el).display !== 'none') return true;
    }
    return false;
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'datetime-local', 'month', 'time', 'week']);
/** A field the keys type into: its keys are its own, undo included. */
function isTextEntry(el: Element | null): boolean {
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type);
    return el instanceof HTMLElement && el.isContentEditable;
}

/** A control Enter or Space presses (or opens, or toggles) by itself. */
function isControl(el: Element | null): boolean {
    return !!el && el !== document.body && el.matches(
        'a[href], button, input, select, textarea, summary, audio, video, [contenteditable], '
        + '[role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], [role="tab"], '
        + '[role="option"], [role="menuitem"], [role="slider"], [role="combobox"]');
}

/** The words beside the Define view's sensitivity slider, for a detection threshold. */
function sensitivityLabel(val: number): string {
    return val > 245 ? "Very High" : val > 230 ? "High" : val > 200 ? "Medium" : "Low";
}

/** The Define view's sensitivity slider and its words, set to the detection threshold the project has (after Undo, KD39). */
function syncSensitivitySlider() {
    const slider = dom.define?.inputSensitivity as HTMLInputElement | undefined;
    if (!slider) return;
    slider.value = String(appState.gridConfig.contentThreshold);
    // The words follow the slider as it shows the value (it keeps to its steps), as they do when it is dragged.
    if (dom.define.labelSensitivity) dom.define.labelSensitivity.textContent = sensitivityLabel(parseInt(slider.value, 10));
}

/**
 * Which way a timing correction moves the pictures, in words. A positive correction draws each picture that
 * much before its tap, so the pictures come earlier than the music; a negative one, later.
 */
function latencyWay(offset: number): string {
    return offset > 0 ? 'earlier than the music' : offset < 0 ? 'later than the music' : '(with the music)';
}

/** The timing correction beside its slider, how far and which way, and the same as what the slider itself is read as. */
function showLatency() {
    const offset = appState.interaction.latencyOffset, by = Math.abs(offset).toFixed(2);
    if (dom.result?.latencyVal) dom.result.latencyVal.textContent = by;
    if (dom.result?.latencyWay) dom.result.latencyWay.textContent = latencyWay(offset);
    dom.result?.latencySlider?.setAttribute('aria-valuetext', offset ? `${by} seconds ${latencyWay(offset)}` : 'with the music');
}

/** The Result view's timing correction slider, its number and its words, showing the correction the project now has. */
function syncLatencyControl() {
    if (dom.result?.latencySlider) (dom.result.latencySlider as HTMLInputElement).value = String(appState.interaction.latencyOffset * 1000);
    showLatency();
}

// Helper for unified touch/mouse coordinates
function getPointerPos(e: MouseEvent | TouchEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;
    
    if ((e as TouchEvent).touches && (e as TouchEvent).touches.length > 0) {
        clientX = (e as TouchEvent).touches[0].clientX;
        clientY = (e as TouchEvent).touches[0].clientY;
    } else {
        clientX = (e as MouseEvent).clientX;
        clientY = (e as MouseEvent).clientY;
    }
    
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    };
}

function setupCanvasInteractions() {
    // Define View Canvas
    dom.define.canvas.addEventListener('mousedown', handleDefineCanvasDown);
    dom.define.canvas.addEventListener('mousemove', handleDefineCanvasMove);
    dom.define.canvas.addEventListener('touchstart', handleDefineCanvasDown, { passive: false });
    dom.define.canvas.addEventListener('touchmove', handleDefineCanvasMove, { passive: false });
    dom.define.canvas.addEventListener('touchend', handleDefineCanvasUp);
    
    window.addEventListener('mouseup', handleDefineCanvasUp);

    // Order View Canvas
    dom.order.canvas.addEventListener('click', handleOrderCanvasClick);
    // Add touchmove listener to order canvas for pinch zoom support
    dom.order.canvas.addEventListener('touchmove', (e: TouchEvent) => {
        if (e.touches.length === 2) {
            if (e.cancelable) e.preventDefault();
            handlePinchZoom(e);
        }
    }, { passive: false });


    // Sync Timeline Canvas (The new main editor)
    dom.sync.timelineCanvas.addEventListener('mousedown', handleTimelineMouseDown);
    dom.sync.timelineCanvas.addEventListener('touchstart', handleTimelineMouseDown, { passive: false });
    
    // Window for smooth dragging
    window.addEventListener('mousemove', handleTimelineMouseMove);
    window.addEventListener('touchmove', handleTimelineMouseMove, { passive: false });
    window.addEventListener('mouseup', handleTimelineMouseUp);
    window.addEventListener('touchend', handleTimelineMouseUp);
}

// Pinch Zoom Logic
function handlePinchZoom(e: TouchEvent) {
    if (e.touches.length !== 2) return;
    
    const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
    );
    
    if (appState.interaction.lastTouchDistance > 0) {
        const delta = dist - appState.interaction.lastTouchDistance;
        if (Math.abs(delta) > 5) {
             const zoomDelta = delta > 0 ? 0.05 : -0.05;
             changeZoom(zoomDelta);
             appState.interaction.lastTouchDistance = dist;
        }
    } else {
        appState.interaction.lastTouchDistance = dist;
    }
}


// --- File Handling ---

// What a chosen file contains, found as soon as it is chosen and remembered, so
// that the project made from it can say what it was made from (a board or a song
// is named by the SHA-256 of its bytes, never by its file name). A file that
// cannot be read gives null and the project is made all the same, without a
// record of it.
const _fileAssets = new WeakMap<File, Promise<StoredAsset | null>>();
function assetOfFile(file: File, kind: AssetKind): Promise<StoredAsset | null> {
    let held = _fileAssets.get(file);
    if (!held) {
        held = assetStore.add(file, { kind, name: file.name }).catch((e) => {
            console.warn(`Could not read ${file.name} to identify it:`, e);
            return null;
        });
        _fileAssets.set(file, held);
    }
    return held;
}

async function handleFiles(fileList: FileList | null | undefined) {
    if (!fileList) return;
    const files = Array.from(fileList);
    dom.errorBox.style.display = 'none';

    for (const file of files) {
        const type = file.type;
        const name = file.name.toLowerCase();
        if (type.startsWith('audio/') || name.endsWith('.mp3') || name.endsWith('.wav')) {
            void assetOfFile(file, 'audio');
            // Check for keywords
            const isBacking = name.includes('backing') || name.includes('inst') || name.includes('karaoke');
            const isVocal = name.includes('vocal') || name.includes('full') || name.includes('mix') || name.includes('demo');

            if (isBacking) {
                appState.files.audioBacking = file;
            } else if (isVocal) {
                appState.files.audioVocal = file;
            } else {
                // Smart fallback slot assignment
                if (!appState.files.audioVocal) {
                    appState.files.audioVocal = file;
                } else if (!appState.files.audioBacking) {
                    appState.files.audioBacking = file;
                } else {
                    // Overwrite vocal as the main track if both full
                    appState.files.audioVocal = file;
                }
            }
        } else if (type === 'application/pdf' || name.endsWith('.pdf')) {
            void assetOfFile(file, 'pdf');
            // Loading a PDF replaces other images since they are different formats
            appState.files.pdf = file;
            appState.files.images = [];
        } else if (type.startsWith('image/')) {
            void assetOfFile(file, 'image');
            // Loading images clears a previous PDF to prevent formats mismatch
            appState.files.pdf = null;
            appState.files.images.push(file);
        }
    }
    
    // Naturally sort loaded images so they appear in correct sequence
    if (appState.files.images.length > 0) {
        appState.files.images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }

    renderUploadedFilesList();
    checkReadyToStart();
}

function renderUploadedFilesList() {
    // 1. Songboard Pages Card
    const listSongboard = dom.upload.listSongboard;
    if (listSongboard) {
        listSongboard.innerHTML = '';
        if (appState.files.pdf) {
            const item = document.createElement('div');
            item.className = 'card-file-item';
            
            const span = document.createElement('span');
            span.textContent = appState.files.pdf.name;
            span.title = appState.files.pdf.name;
            item.appendChild(span);

            const removeBtn = document.createElement('button');
            removeBtn.className = 'remove-btn';
            removeBtn.textContent = '×';
            removeBtn.title = 'Remove PDF';
            removeBtn.onclick = (e) => {
                e.stopPropagation();
                appState.files.pdf = null;
                renderUploadedFilesList();
                checkReadyToStart();
            };
            item.appendChild(removeBtn);
            listSongboard.appendChild(item);

            dom.upload.statusSongboard.textContent = "PDF Loaded";
            dom.upload.cardSongboard.classList.add('filled');
        } else if (appState.files.images.length > 0) {
            appState.files.images.forEach((file, index) => {
                const item = document.createElement('div');
                item.className = 'card-file-item';
                
                const span = document.createElement('span');
                span.textContent = `${index + 1}. ${file.name}`;
                span.title = file.name;
                item.appendChild(span);

                const removeBtn = document.createElement('button');
                removeBtn.className = 'remove-btn';
                removeBtn.textContent = '×';
                removeBtn.title = `Remove image ${file.name}`;
                removeBtn.onclick = (e) => {
                    e.stopPropagation();
                    appState.files.images.splice(index, 1);
                    renderUploadedFilesList();
                    checkReadyToStart();
                };
                item.appendChild(removeBtn);
                listSongboard.appendChild(item);
            });

            dom.upload.statusSongboard.textContent = `${appState.files.images.length} images loaded`;
            dom.upload.cardSongboard.classList.add('filled');
        } else {
            dom.upload.statusSongboard.textContent = "No images loaded";
            dom.upload.cardSongboard.classList.remove('filled');
        }
    }

    // 2. Vocal Card
    const listVocal = dom.upload.listVocal;
    if (listVocal) {
        listVocal.innerHTML = '';
        if (appState.files.audioVocal) {
            const item = document.createElement('div');
            item.className = 'card-file-item';

            const span = document.createElement('span');
            span.textContent = appState.files.audioVocal.name;
            span.title = appState.files.audioVocal.name;
            item.appendChild(span);

            const removeBtn = document.createElement('button');
            removeBtn.className = 'remove-btn';
            removeBtn.textContent = '×';
            removeBtn.title = 'Remove vocal';
            removeBtn.onclick = (e) => {
                e.stopPropagation();
                appState.files.audioVocal = null;
                renderUploadedFilesList();
                checkReadyToStart();
            };
            item.appendChild(removeBtn);
            listVocal.appendChild(item);

            dom.upload.statusVocal.textContent = appState.files.audioVocal.name;
            dom.upload.cardVocal.classList.add('filled');
        } else {
            dom.upload.statusVocal.textContent = "No audio loaded";
            dom.upload.cardVocal.classList.remove('filled', 'selected');
        }
    }

    // 3. Backing Card
    const listBacking = dom.upload.listBacking;
    if (listBacking) {
        listBacking.innerHTML = '';
        if (appState.files.audioBacking) {
            const item = document.createElement('div');
            item.className = 'card-file-item';

            const span = document.createElement('span');
            span.textContent = appState.files.audioBacking.name;
            span.title = appState.files.audioBacking.name;
            item.appendChild(span);

            const removeBtn = document.createElement('button');
            removeBtn.className = 'remove-btn';
            removeBtn.textContent = '×';
            removeBtn.title = 'Remove backing';
            removeBtn.onclick = (e) => {
                e.stopPropagation();
                appState.files.audioBacking = null;
                renderUploadedFilesList();
                checkReadyToStart();
            };
            item.appendChild(removeBtn);
            listBacking.appendChild(item);

            dom.upload.statusBacking.textContent = appState.files.audioBacking.name;
            dom.upload.cardBacking.classList.add('filled');
        } else {
            dom.upload.statusBacking.textContent = "No audio loaded";
            dom.upload.cardBacking.classList.remove('filled', 'selected');
        }
    }

    // A PDF newly held as the board is looked round for artwork outside its pages (KD55).
    sheetOffer?.refresh();
}

function checkReadyToStart() {
    const hasVisuals = appState.files.pdf || appState.files.images.length > 0;
    const hasAudio = !!appState.files.audioVocal || !!appState.files.audioBacking;
    dom.upload.btnGenerate.disabled = !(hasVisuals && hasAudio);
}

function resetUploads() {
    appState.files.pdf = null;
    appState.files.images = [];
    appState.files.audioVocal = null;
    appState.files.audioBacking = null;
    
    renderUploadedFilesList();
    checkReadyToStart();
}

// --- Board Mode Logic ---
function startBoardMode() {
    makeActive = false;
    projectGeneration++;
    forgetTilePictures();
    latestOpened = ++projectsBegun;
    appState.mode = 'board';
    appState.pages = [];
    resetIds();
    
    // Create a blank A4 canvas (794x1123 px approx @ 96 DPI)
    // We'll scale it down slightly for screen viewing
    const width = 794; 
    const height = 1123;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, width, height);
    }
    
    // Create Image from blank canvas
    const img = new Image();
    img.src = canvas.toDataURL();
    img.onload = () => {
        appState.pages.push({ image: img, width, height, symbols: [], sequence: [] });
        beginHistory();
        switchView('define-symbols-view');
        setTimeout(() => { resizeCanvas(); drawCanvas(); }, 100);
    };
}

function addEmptyTile() {
    const page = appState.pages[appState.currentPageIndex];
    if (!page) return;
    
    const size = 150;
    const x = Math.max(0, (page.width / 2) - (size / 2));
    const y = Math.max(0, (page.height / 2) - (size / 2));
    
    saveHistoryState();
    page.symbols.push({
        x, y, width: size, height: size,
        customImage: null // Empty placeholder
    });
    
    // Select it
    appState.interaction.selectedIndices.clear();
    appState.interaction.selectedIndices.add(page.symbols.length - 1);
    drawCanvas(); updateToolbarUI();
    saveHistoryState();
}

/** One page of a board as a picture: its background, then its tiles (an empty one as an outline). */
function boardPageCanvas(page: ProjectPage): HTMLCanvasElement | null {
    const canvas = document.createElement('canvas');
    canvas.width = page.width;
    canvas.height = page.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(page.image, 0, 0);
    page.symbols.forEach((sym: any) => {
        if (sym.customImage) {
            drawPictureFitted(ctx, sym.customImage, sym.x, sym.y, sym.width, sym.height, true);
        } else {
            // Draw placeholder outline if empty
            ctx.strokeStyle = '#ccc';
            ctx.lineWidth = 2;
            ctx.strokeRect(sym.x, sym.y, sym.width, sym.height);
        }
    });
    return canvas;
}

/**
 * Where a page came from, for the paper it is printed on (src/runtime/paper.ts): from no file, a page the app made;
 * else a page of an uploaded PDF or an uploaded picture. A page added to a board has no source of its own and is the
 * first page's size (addBlankPage), so it takes the first page's paper.
 */
function originOfPage(page: ProjectPage): PageOrigin {
    const source = page.source ?? appState.pages[0]?.source;
    if (!source) return 'made';
    const kind = assetStore.get(source.asset)?.kind ?? appState.origin.assets.find((r) => r.id === source.asset)?.kind;
    return kind === 'pdf' ? 'pdf' : 'picture';
}

/**
 * The printable board: every page, one PDF page each. A page the app made is a page of A4 with the board on it, so it
 * prints at its size at Actual size; an uploaded page keeps its own paper (src/runtime/paper.ts).
 */
async function downloadBoardPdf() {
    if (appState.pages.length === 0) return;
    const { jsPDF } = await import("jspdf");
    let pdf: InstanceType<typeof jsPDF> | null = null;
    for (const page of appState.pages) {
        const canvas = boardPageCanvas(page);
        if (!canvas) return;
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        const paper = printedPage(page.width, page.height, originOfPage(page));
        if (!pdf) pdf = new jsPDF({ orientation: paper.orientation, unit: 'pt', format: [paper.width, paper.height] });
        else pdf.addPage([paper.width, paper.height], paper.orientation);
        const { x, y, width, height } = paper.picture;
        pdf.addImage(imgData, 'JPEG', x, y, width, height);
    }
    pdf?.save("symbol-board.pdf");
}

async function downloadBoardImages() {
    const pages = appState.pages.filter((p) => p.symbols.length > 0);
    if (pages.length === 0) {
        alert("No symbols to download.");
        return;
    }
    // One page keeps the names it always had; several are told apart by their page.
    const several = appState.pages.length > 1;

    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();

    appState.pages.forEach((page, p) => {
        page.symbols.forEach((sym: any, i: number) => {
            const canvas = document.createElement('canvas');
            canvas.width = sym.width;
            canvas.height = sym.height;
            const ctx = canvas.getContext('2d');

            if (ctx) {
                if (sym.customImage) {
                    drawPictureFitted(ctx, sym.customImage, 0, 0, sym.width, sym.height);
                } else {
                    // If it's a cropped symbol from the background
                    ctx.drawImage(page.image, sym.x, sym.y, sym.width, sym.height, 0, 0, sym.width, sym.height);
                }

                const data = canvas.toDataURL('image/png').split(',')[1];
                zip.file(several ? `page${p + 1}_symbol_${i + 1}.png` : `symbol_${i + 1}.png`, data, {base64: true});
            }
        });
    });

    const content = await zip.generateAsync({type:"blob"});
    saveAs(content, "symbol_images.zip");
}


/**
 * Say, by content, which board each page of the project just made came from and
 * which songs it is made with, so a file saved from it can name them. The songs
 * are identified now (not at the first save) because a save should not wait on
 * reading a long recording.
 */
async function recordSources(pageBoxes: readonly (PageBox | null)[] | null = null) {
    const f = appState.files;
    if (f.pdf) {
        const board = await assetOfFile(f.pdf, 'pdf');
        if (board) {
            appState.pages.forEach((page, i) => {
                const pageBox = pageBoxes?.[i];
                page.source = { asset: board.id, page: i + 1, ...(pageBox ? { pageBox: { ...pageBox } } : {}) };
            });
        }
    } else {
        for (let i = 0; i < appState.pages.length; i++) {
            const board = f.images[i] ? await assetOfFile(f.images[i], 'image') : null;
            if (board) appState.pages[i].source = { asset: board.id, page: 1 };
        }
    }
    await Promise.all([f.audioVocal, f.audioBacking].map(song => song && assetOfFile(song, 'audio')));
}

/** Point the Order and Sync players at the song the person added, if any, and decode it for the waveform. */
async function loadSongForSync() {
    const syncFile = appState.files.audioVocal || appState.files.audioBacking;
    if (!syncFile) return;
    const url = createLocalUrl(syncFile);
    dom.sync.audio.src = url;
    if (dom.order.audio) dom.order.audio.src = url;
    // Decode audio for waveform
    const ctx = new AudioContext();
    const buffer = await syncFile.arrayBuffer();
    appState.audioBuffer = await ctx.decodeAudioData(buffer);
    ctx.close();
}

/**
 * Make a project from the files the Upload view holds. `pageBoxes` is the teacher's answer where the PDF keeps artwork
 * outside its pages (KD55): how much wider than its own area each page is read, or null for the pages as the PDF shows them.
 */
async function startProject(pageBoxes: readonly (PageBox | null)[] | null = null) {
    makeActive = false;
    projectGeneration++;
    forgetTilePictures();
    latestOpened = ++projectsBegun;
    appState.mode = 'karaoke';
    switchView('loading-view');
    try {
        appState.pages = [];
        appState.origin = emptyOrigin();
        resetIds();
        if (appState.files.pdf) await processPdf(appState.files.pdf, pageBoxes);
        else if (appState.files.images.length > 0) {
            appState.files.images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            for (const file of appState.files.images) await processImageFile(file);
        }
        await recordSources(pageBoxes);

        await loadSongForSync();

        // Auto-detect tiles on every page up front, so the Define stage opens
        // with symbols already identified. The user only tweaks the threshold
        // (which re-detects) or edits by hand if the automatic pass is off —
        // faster than starting from a blank page every time.
        for (let i = 0; i < appState.pages.length; i++) runGridDetection(i, false);
        alignmentToBegin = { held: null, fresh: true };   // made here from its files: a sure result is applied by itself
        beginHistory();

        switchView('define-symbols-view');
        setTimeout(() => { resizeCanvas(); drawCanvas(); }, 100);
    } catch (e) {
        console.error(e);
        dom.errorBox.textContent = "Error: " + e.message;
        dom.errorBox.style.display = 'block';
        switchView('upload-view');
    }
}

/**
 * A board picture, decoded. One way to read one, used to make a project from its
 * pictures and to put a reopened project's pictures back, so both give the same
 * pixels. `url` is for a caller that only measures it and releases the URL itself.
 */
function loadBoardImage(file: File, url: string = createLocalUrl(file)): Promise<HTMLImageElement> {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
    });
}

async function processImageFile(file: File) {
    const img = await loadBoardImage(file);
    appState.pages.push({ image: img, width: img.naturalWidth, height: img.naturalHeight, symbols: [], sequence: [] });
}

// ============================================================
// Import from Video: pull the audio out (to use as the song) and grab a frame
// each time the picture changes (candidate tiles), then rebuild an editable
// project. All processing is local to the browser — nothing is uploaded.
// ============================================================

let _videoCandidates: { time: number; dataUrl: string; content?: number }[] = [];
let _videoAudioFile: File | null = null;
// Tile crop defined on the first captured frame (normalized 0..1), applied to
// every frame so the imported tiles come out uniform. Null = use whole frames.
let _videoCroppedUrls: string[] | null = null;

/**
 * The picker lets go of the frames it captured once a project is made from them (KD07): the tiles hold the ones
 * chosen, and nothing else needs the rest. A frame held at a `blob:` address has the address revoked.
 */
function releaseVideoFrames() {
    for (const url of [..._videoCandidates.map(c => c.dataUrl), ...(_videoCroppedUrls ?? [])]) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    }
    _videoCandidates = [];
    _videoCroppedUrls = null;
    const grid = document.getElementById('video-frame-grid');
    if (grid) grid.replaceChildren();
    document.getElementById('video-crop-img')?.removeAttribute('src');
}

async function handleVideoImport(file: File) {
    const overlay = document.getElementById('video-processing-overlay')!;
    const status = document.getElementById('video-processing-text')!;
    overlay.style.display = 'flex';
    const setStatus = (t: string) => { status.textContent = t; };

    try {
        const url = createLocalUrl(file);
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        (video as any).playsInline = true;
        video.preload = 'auto';
        await new Promise<void>((res, rej) => {
            video.onloadedmetadata = () => res();
            video.onerror = () => rej(new Error('Could not read that video file.'));
        });
        const duration = isFinite(video.duration) ? video.duration : 0;
        if (!duration) throw new Error('Video has no readable duration.');

        // --- 1. Extract audio → a song file ---
        setStatus('Extracting audio…');
        _videoAudioFile = await extractAudioFromVideo(file, setStatus).catch(() => null);

        // --- 2. Sample frames, keep one per visible change ---
        setStatus('Looking for tiles…');
        _videoCandidates = await sampleSceneFrames(video, duration, setStatus);

        // --- 3. Work out which import flow this capture needs ---
        setStatus('Checking the layout…');
        URL.revokeObjectURL(url);
        await openVideoPicker();
        overlay.style.display = 'none';
    } catch (e: any) {
        overlay.style.display = 'none';
        alert('Video import failed: ' + (e?.message || e));
    }
}

// Fast path: decode the container's audio track and re-encode to WAV (no
// realtime wait). Falls back to a realtime capture if the browser won't decode
// the video's audio directly.
async function extractAudioFromVideo(file: File, setStatus: (t: string) => void): Promise<File> {
    try {
        const ctx = new AudioContext();
        const buf = await file.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(buf.slice(0));
        ctx.close();
        const wav = audioBufferToWav(audioBuf);
        return new File([wav], 'extracted-audio.wav', { type: 'audio/wav' });
    } catch {
        setStatus('Extracting audio (real-time)…');
        return await captureAudioRealtime(file);
    }
}

// Realtime fallback: play the video and record just its audio track.
function captureAudioRealtime(file: File): Promise<File> {
    return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.src = createLocalUrl(file);
        v.onloadedmetadata = () => {
            const stream = (v as any).captureStream ? (v as any).captureStream() : (v as any).mozCaptureStream();
            const audioTracks = stream.getAudioTracks();
            if (!audioTracks.length) { reject(new Error('no audio track')); return; }
            const rec = new MediaRecorder(new MediaStream(audioTracks));
            const chunks: BlobPart[] = [];
            rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
            rec.onstop = () => resolve(new File(chunks, 'extracted-audio.webm', { type: rec.mimeType || 'audio/webm' }));
            rec.start();
            v.play();
            v.onended = () => rec.stop();
        };
        v.onerror = () => reject(new Error('audio capture failed'));
    });
}

// Seek through the video and keep one frame per distinct, settled picture.
//
// A karaoke tile changes only a SMALL region of the frame (the active card),
// and the cards all look alike, so a whole-frame average washes the change out
// and tiles get missed. Instead we downscale, split into blocks, and use the
// STRONGEST block change, so a localized tile swap still registers. We capture
// once the picture has settled (little motion vs the previous probe) — with a
// fallback after a few probes so a never-quite-still frame is still caught — and
// only when it differs from the last kept tile, so each distinct tile lands once.
async function sampleSceneFrames(video: HTMLVideoElement, duration: number, setStatus: (t: string) => void) {
    const step = Math.max(0.15, Math.min(0.3, duration / 500));   // finer probing
    // Probe resolution and block grid. Measured directly against a real full-page
    // recording (a static board where only a thin highlight ring moves between
    // tiles): at the original 48x27 probe with a 6x4 block grid, the ring's whole
    // effect on its containing block averaged out to as little as 7.9 — UNDER
    // NEW_TILE below, so most tile-to-tile transitions were silently missed and a
    // 10s capture with ~20 real transitions kept only 3 frames. A finer block grid
    // (16x9, so a small localised change occupies more of the block it falls in
    // rather than being diluted across a big one) raised that same signal to 13.8+
    // — a real margin above the threshold — while a genuine conveyor-video capture
    // (export_720.webm, this session's own rendered output) produced the exact
    // same 5 captures at the exact same timestamps as before, so this costs
    // conveyor videos nothing.
    const SW = 64, SH = 36;
    const small = document.createElement('canvas'); small.width = SW; small.height = SH;
    const sctx = small.getContext('2d', { willReadFrequently: true })!;
    const full = document.createElement('canvas');
    full.width = video.videoWidth || 640; full.height = video.videoHeight || 360;
    const fctx = full.getContext('2d')!;

    const seek = (t: number) => new Promise<void>(res => {
        const done = () => { video.removeEventListener('seeked', done); res(); };
        video.addEventListener('seeked', done);
        video.currentTime = Math.min(t, duration - 0.01);
    });

    // Largest per-block mean channel difference between two downscaled frames — a
    // change confined to one region (a swapped tile, or a highlight ring moving on
    // an otherwise-static board) scores high even though the rest of the frame is
    // unchanged.
    const GX = 16, GY = 9, BW = SW / GX, BH = SH / GY;
    const blockMaxDiff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        let worst = 0;
        for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
            let sum = 0, n = 0;
            for (let y = Math.floor(gy * BH); y < (gy + 1) * BH; y++) {
                for (let x = Math.floor(gx * BW); x < (gx + 1) * BW; x++) {
                    const i = (y * SW + x) * 4;
                    sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
                    n += 3;
                }
            }
            const m = sum / Math.max(1, n);
            if (m > worst) worst = m;
        }
        return worst;
    };

    // `content` = fraction of the frame that is not background. The title card is
    // near zero; a frame with tiles on it is not. Computed from the downscaled
    // probe we already have, so it costs nothing.
    const contentRatio = (px: Uint8ClampedArray) => {
        const bg = [px[0], px[1], px[2]];
        let on = 0;
        for (let i = 0; i < px.length; i += 4) {
            if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 40) on++;
        }
        return on / (SW * SH);
    };
    const results: { time: number; dataUrl: string; content: number }[] = [];
    let lastKept: Uint8ClampedArray | null = null;
    let prevProbe: Uint8ClampedArray | null = null;
    let pending = 0;
    const NEW_TILE = 12;   // block change vs the last kept tile → a different tile
    const SETTLED = 9;     // block change vs the previous probe below this → not animating
    for (let t = 0; t < duration; t += step) {
        await seek(t);
        sctx.drawImage(video, 0, 0, SW, SH);
        const cur = sctx.getImageData(0, 0, SW, SH).data;
        const motion = prevProbe ? blockMaxDiff(cur, prevProbe) : 0;
        const vsKept = lastKept ? blockMaxDiff(cur, lastKept) : Infinity;
        if (vsKept > NEW_TILE) {
            // A new tile is on screen — capture it once it settles, or after a few
            // probes of sustained change so we never miss a fast/uneasy transition.
            if (motion <= SETTLED || pending >= 3) {
                fctx.drawImage(video, 0, 0, full.width, full.height);
                results.push({ time: t, dataUrl: full.toDataURL('image/png'), content: contentRatio(cur) });
                lastKept = cur.slice();
                pending = 0;
                setStatus(`Found ${results.length} tile${results.length === 1 ? '' : 's'}…`);
            } else {
                pending++;
            }
        } else {
            pending = 0;
        }
        prevProbe = cur.slice();
    }
    return results;
}

// Render the candidate grid, showing cropped thumbnails when a crop is applied.
/**
 * Draw the captured frames, each with its tick. `keepTicks` is for the same frames drawn again (cropped, or whole
 * again): each keeps the tick the teacher left it, where a new capture starts with every frame ticked but the blank
 * ones (KD05).
 */
function renderVideoGrid(keepTicks = false) {
    const grid = document.getElementById('video-frame-grid')!;
    const ticks = keepTicks ? [...grid.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((box) => box.checked) : [];
    grid.innerHTML = '';
    if (_videoCandidates.length === 0) {
        grid.innerHTML = '<p style="color: var(--text-muted);">No distinct frames were found. The video may be too static.</p>';
        return;
    }
    const urls = _videoCroppedUrls ?? _videoCandidates.map(c => c.dataUrl);
    _videoCandidates.forEach((c, i) => {
        const cell = document.createElement('label');
        cell.className = 'vframe';
        // A near-empty capture is the title card or a fade, not a tile. Leave it
        // unticked rather than making you spot it and untick it yourself.
        const blank = (c.content ?? 1) < 0.02;
        cell.innerHTML =
            `<input type="checkbox" data-idx="${i}"${ticks[i] ?? !blank ? ' checked' : ''}>` +
            `<img src="${urls[i]}" alt="frame at ${c.time.toFixed(1)}s">` +
            `<span class="vframe-time">${c.time.toFixed(1)}s${blank ? ' · blank' : ''}</span>`;
        grid.appendChild(cell);
    });
}

// Run the app's own tile detection over a captured video frame, exactly as it
// runs over a PDF page, and return the boxes it finds as fractions of the frame.
// This is the same code path and the same sensitivity setting the Refine Grid
// stage uses, so what it finds here is what it would find there.
type FrameBox = { x: number; y: number; w: number; h: number };

// Detection runs on a downscaled copy: boxes come back as fractions either way,
// and doing ~60 frames at full resolution is seconds of frozen UI for no gain.
const FRAME_DETECT_W = 560;

/**
 * Turn a video frame into a black-on-white ink mask, measured against the
 * background it actually has rather than an absolute brightness.
 *
 * detectBoxes asks "is this pixel darker than `threshold`?", which suits a
 * songboard scanned on white paper. A rendered video frame has whatever
 * background colour the teacher chose — the default alone is #f0f8ff, whose red
 * channel is below the default threshold, so EVERY pixel reads as ink and the
 * whole frame comes back as one box. A canon makes it worse by washing a tint
 * behind each voice row.
 *
 * Taking the median of each row as that row's background fixes both: a band wash
 * becomes the local background and cancels out, leaving only the tiles standing
 * proud of it.
 */
/**
 * How far a pixel must sit from the background to count as ink.
 *
 * Measured by sweeping a rendered conveyor frame and a canon frame: below ~40
 * the soft drop shadow under each tile counts as ink and bridges the gaps, so
 * neighbouring tiles weld into one box; above ~70 pale tiles start dropping out.
 * Between 50 and 65 both frames segment exactly right — a conveyor into its
 * three visible tiles, a canon into two voice rows of four. This sits in the
 * middle of that range.
 */
const FRAME_INK_MARGIN = 57;

/**
 * The margin at the sensitivity the teacher has set (the crop editor's slider, which is the Define view's: 150 to
 * 254). At the sensitivity a project starts with it is FRAME_INK_MARGIN, the margin measured above; each step more
 * sensitive lowers it by as much, so that a fainter tile stands out from the background, and each step less raises
 * it. At the slider's most sensitive it is 48, where a tile's shadow can begin to count; at its least, 152, where
 * only a strong tile is found. The detection always used the one margin, whatever the slider said (KD08).
 */
function frameInkMargin(): number {
    return FRAME_INK_MARGIN + (LEGACY_GRID_DEFAULTS.contentThreshold - appState.gridConfig.contentThreshold);
}

/**
 * The frame's own background colour, from a ring around its edge. Every layout
 * the app renders — conveyor, canon rows, spotlight, now/next — insets its
 * tiles, so the border is background. Taking the median across the whole ring
 * shrugs off the odd label pill or tile that strays into it.
 *
 * (Sampling per row instead looks tempting and is wrong: on any row where the
 * tiles cover more than half the width, the row median IS a tile, and a mask
 * built from it comes out inverted — background as ink, tiles as holes.)
 */
function sampleFrameBackground(data: Uint8ClampedArray, w: number, h: number): number[] {
    const samples: number[][] = [[], [], []];
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
    const push = (x: number, y: number) => {
        const i = (y * w + x) * 4;
        samples[0].push(data[i]); samples[1].push(data[i + 1]); samples[2].push(data[i + 2]);
    };
    for (let y = 0; y < band; y++) for (let x = 0; x < w; x += 3) { push(x, y); push(x, h - 1 - y); }
    for (let x = 0; x < band; x++) for (let y = 0; y < h; y += 3) { push(x, y); push(w - 1 - x, y); }
    return samples.map(s => { s.sort((a, b) => a - b); return s[s.length >> 1] ?? 255; });
}

function frameInkMask(data: Uint8ClampedArray, w: number, h: number, margin = FRAME_INK_MARGIN): Uint8ClampedArray {
    const bg = sampleFrameBackground(data, w, h);
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
        const d = Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2]));
        // A canon washes a faint tint behind each voice row; the margin has to
        // clear that without losing a pale tile.
        const v = d > margin ? 0 : 255;
        out[i] = v; out[i + 1] = v; out[i + 2] = v; out[i + 3] = 255;
    }
    return out;
}

/**
 * Split any box that holds two tiles stacked on top of each other.
 *
 * detectBoxes segments rows across the WHOLE frame first, so two vertically
 * adjacent tiles separated by a thin rule land in one band — which is exactly
 * how a canon frame is laid out: voice 1's active tile sits directly above voice
 * 2's, parted by a dashed divider. Re-scanning rows using only the columns
 * inside a box gets the gap back, because a horizontal dashed line is nearly
 * nothing within one tile's width.
 */
function splitStackedBoxes(mask: Uint8ClampedArray, w: number, h: number, boxes: SymbolTile[]): SymbolTile[] {
    const out: SymbolTile[] = [];
    for (const b of boxes) {
        const x0 = Math.max(0, Math.round(b.x)), x1 = Math.min(w, Math.round(b.x + b.width));
        const y0 = Math.max(0, Math.round(b.y)), y1 = Math.min(h, Math.round(b.y + b.height));
        const span = Math.max(1, x1 - x0);
        const bands: { s: number; e: number }[] = [];
        let inBand = false, start = 0;
        for (let y = y0; y < y1; y++) {
            let ink = 0;
            for (let x = x0; x < x1; x++) if (mask[(y * w + x) * 4] < 128) ink++;
            // A real tile row fills a good part of its own width; a divider rule
            // crossing the box contributes almost nothing at this scale.
            if (ink > span * 0.12) { if (!inBand) { inBand = true; start = y; } }
            else if (inBand) { inBand = false; if (y - start > h * 0.04) bands.push({ s: start, e: y }); }
        }
        if (inBand && y1 - start > h * 0.04) bands.push({ s: start, e: y1 });
        if (bands.length < 2) { out.push(b); continue; }
        for (const band of bands) out.push({ x: b.x, y: band.s, width: b.width, height: band.e - band.s });
    }
    return out;
}

/**
 * Segment an ink mask into boxes: horizontal bands, then columns within each.
 *
 * Deliberately NOT detectBoxes. That one starts a band from about two inked
 * pixels in a scanline, which is right for a scanned page of line art and far
 * too eager on a rendered frame, where a dashed divider or a drop shadow is
 * enough to join everything together. These thresholds want a real share of the
 * width before they believe in a row.
 */
function segmentFrameMask(mask: Uint8ClampedArray, w: number, h: number): SymbolTile[] {
    const inked = (x: number, y: number) => mask[(y * w + x) * 4] < 128 ? 1 : 0;
    const bands: { s: number; e: number }[] = [];
    let inBand = false, start = 0;
    for (let y = 0; y < h; y++) {
        let c = 0;
        for (let x = 0; x < w; x++) c += inked(x, y);
        if (c > w * 0.05) { if (!inBand) { inBand = true; start = y; } }
        else if (inBand) { inBand = false; if (y - start > h * 0.05) bands.push({ s: start, e: y }); }
    }
    if (inBand && h - start > h * 0.05) bands.push({ s: start, e: h });

    const out: SymbolTile[] = [];
    for (const band of bands) {
        const bh = band.e - band.s;
        let inCol = false, cs = 0;
        for (let x = 0; x < w; x++) {
            let c = 0;
            for (let y = band.s; y < band.e; y++) c += inked(x, y);
            if (c > bh * 0.25) { if (!inCol) { inCol = true; cs = x; } }
            else if (inCol) { inCol = false; if (x - cs > w * 0.03) out.push({ x: cs, y: band.s, width: x - cs, height: bh }); }
        }
        if (inCol && w - cs > w * 0.03) out.push({ x: cs, y: band.s, width: w - cs, height: bh });
    }
    return out;
}

function detectFrameTiles(img: HTMLImageElement): FrameBox[] {
    const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
    if (!nw || !nh) return [];
    const w = Math.min(nw, FRAME_DETECT_W);
    const h = Math.max(1, Math.round(nh * (w / nw)));
    const mask = frameInkMask(imagePixels(img, w, h), w, h, frameInkMargin());
    const raw = splitStackedBoxes(mask, w, h, segmentFrameMask(mask, w, h));
    const boxes = raw
        // Ignore slivers, and anything spanning almost the whole frame in either
        // direction — that is a band wash or a divider rule, never a tile. The
        // height guard is what rejects the box wrapping both voices of a canon.
        .filter(b => b.width > w * 0.06 && b.height > h * 0.08
                  && b.width < w * 0.92 && b.height < h * 0.9)
        .map(b => ({ x: b.x / w, y: b.y / h, w: b.width / w, h: b.height / h }));
    return dropContainerBoxes(boxes);
}

/**
 * Throw away any box that wholly contains another one.
 *
 * The row pass in detectBoxes treats a scanline as "ink" from about two pixels,
 * so a canon's dashed divider or a voice-label pill is enough to weld separate
 * rows into one band. The band then comes back as a box wrapping several real
 * tiles, and cropping to it yields the tile-inside-a-tile pictures a canon
 * section produces today. A tile never contains another tile, so a container is
 * always the wrong answer — keep the innermost boxes.
 */
function dropContainerBoxes(boxes: FrameBox[]): FrameBox[] {
    if (boxes.length < 2) return boxes;
    const pad = 0.01;   // tolerance, in frame fractions, for near-coincident edges
    const contains = (a: FrameBox, b: FrameBox) =>
        a.x <= b.x + pad && a.y <= b.y + pad &&
        a.x + a.w >= b.x + b.w - pad && a.y + a.h >= b.y + b.h - pad &&
        a.w * a.h > b.w * b.h * 1.2;   // strictly bigger, not just rounding noise
    const kept = boxes.filter(a => !boxes.some(b => b !== a && contains(a, b)));
    return kept.length ? kept : boxes;
}

// Best default among the detected tiles: the one nearest the centre of the
// frame, breaking ties by area. In a conveyor that is the active tile; in a
// canon it is whichever voice row sits closest to the middle, and the others are
// one tap away.
function bestTileBox(boxes: FrameBox[]) {
    let best = null, bestScore = -Infinity;
    for (const b of boxes) {
        const dx = (b.x + b.w / 2) - 0.5, dy = (b.y + b.h / 2) - 0.5;
        const score = b.w * b.h * 2 - Math.hypot(dx, dy);
        if (score > bestScore) { bestScore = score; best = b; }
    }
    return best;
}

/**
 * Which box on THIS frame corresponds to the tile the user picked.
 *
 * Scored on shape first, then position: a video whose layout changes partway —
 * a canon section splitting one row of tiles into two voice rows — moves the
 * tile without resizing it much, so size similarity is the more reliable signal.
 * `previous` pulls the choice towards last frame's answer, which is what keeps
 * the crop locked to ONE voice through a canon instead of flipping between two
 * near-identical rows.
 */
function matchFrameBox(boxes: FrameBox[], reference: FrameBox, previous: FrameBox | null): FrameBox | null {
    if (!boxes.length) return null;
    const mid = (b: FrameBox) => [b.x + b.w / 2, b.y + b.h / 2];
    const [rx, ry] = mid(reference);
    let best: FrameBox | null = null, bestScore = -Infinity;
    for (const b of boxes) {
        const [bx, by] = mid(b);
        // 1 when the box is the same shape as the reference, falling off with
        // relative difference in each dimension.
        const shape = 1 - Math.min(1, (Math.abs(b.w - reference.w) / Math.max(0.01, reference.w)
                                     + Math.abs(b.h - reference.h) / Math.max(0.01, reference.h)) / 2);
        const near = 1 - Math.min(1, Math.hypot(bx - rx, by - ry));
        let score = shape * 2 + near;
        if (previous) {
            const [px, py] = mid(previous);
            score += (1 - Math.min(1, Math.hypot(bx - px, by - py))) * 1.5;
        }
        if (score > bestScore) { bestScore = score; best = b; }
    }
    return best;
}

// ---- Full-page video import: the whole board on screen, a highlight moving --
//
// A "conveyor" video shows 1-3 large tiles occupying most of the frame, and the
// existing crop-one-region-and-repeat-per-frame flow suits that. Some videos
// instead keep the ENTIRE songboard on screen throughout and only move a
// highlight ring between tiles — a screen recording of a real board being sung
// through, for instance. Cropping to one small region and applying it to every
// captured frame is the wrong model there: the board never changes at that
// location except when the highlight happens to be passing through it, so
// every crop comes out a near-duplicate of the same one tile. What's actually
// wanted is the opposite of cropping — detect every tile ONCE, then use the
// highlight's position each frame to reconstruct the reading order and timing
// automatically, the way the Sync stage would if you tapped along by hand.

const FULL_PAGE_MIN_TILES = 6;

// How many distinct horizontal rows a set of boxes falls into. The structural
// tell that separates a full board from a conveyor: drawSym always vertically
// centres every tile on the same line, so a conveyor's next/prev spread — even
// at its widest, 1 previous + 4 next — is always ONE row. A real board is laid
// out in several. Walking boxes in vertical order and starting a new row
// whenever the gap from the current row exceeds most of a tile's height is
// simpler and more robust here than pairwise clustering.
function countDistinctRows(boxes: FrameBox[]): number {
    if (!boxes.length) return 0;
    const items = boxes.map(b => ({ cy: b.y + b.h / 2, h: b.h })).sort((a, b) => a.cy - b.cy);
    let rows = 1, rowCy = items[0].cy, rowH = items[0].h;
    for (let i = 1; i < items.length; i++) {
        if (items[i].cy - rowCy > rowH * 0.6) { rows++; rowCy = items[i].cy; rowH = items[i].h; }
        else { rowCy = (rowCy + items[i].cy) / 2; rowH = Math.max(rowH, items[i].h); }
    }
    return rows;
}

function looksLikeFullPageBoard(boxes: FrameBox[]): boolean {
    return boxes.length >= FULL_PAGE_MIN_TILES && countDistinctRows(boxes) >= 2;
}

function iou(a: FrameBox, b: FrameBox): number {
    const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
    const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
    const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    const union = a.w * a.h + b.w * b.h - inter;
    return union > 0 ? inter / union : 0;
}

function medianBox(boxes: FrameBox[]): FrameBox {
    const med = (vals: number[]) => { const s = vals.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    return { x: med(boxes.map(b => b.x)), y: med(boxes.map(b => b.y)), w: med(boxes.map(b => b.w)), h: med(boxes.map(b => b.h)) };
}

/**
 * Union the tile boxes detected across several sampled frames into one stable
 * board layout.
 *
 * A single frame's detection can be thrown off by whichever tile happens to be
 * glowing at that instant — the glow can nudge a measured edge outward, or
 * bridge into a neighbour. Pooling several frames means each region only needs
 * to be detected cleanly on SOME of them, not on the one frame that happened to
 * be checked. A region seen on too few frames is more likely a one-off
 * detection glitch than a real tile, so it's dropped rather than kept as noise.
 */
function clusterBoardRegions(frameBoxes: FrameBox[][]): FrameBox[] {
    const groups: { ref: FrameBox; members: FrameBox[] }[] = [];
    for (const boxes of frameBoxes) {
        for (const b of boxes) {
            const g = groups.find(g => iou(g.ref, b) > 0.35);
            if (g) { g.members.push(b); g.ref = medianBox(g.members); }
            else groups.push({ ref: b, members: [b] });
        }
    }
    const minVotes = Math.max(2, Math.ceil(frameBoxes.length * 0.3));
    return groups.filter(g => g.members.length >= minVotes).map(g => medianBox(g.members));
}

/**
 * How "highlighted" one region looks in one frame: samples a thin ring just
 * outside its box — the same inset a glow sits in, see the sheet-mode glow in
 * `drawSheetFrame` — and scores it by how far those pixels stray from the
 * frame's own background AND how saturated they are. Weighting by saturation
 * is what separates a real highlight ring from plain dark ink or a border
 * line: a glow is usually a vivid, saturated colour, while text and borders
 * sit close to black or grey and gain little from this bonus.
 */
function regionHighlightScore(px: Uint8ClampedArray, w: number, h: number, bg: number[], region: FrameBox): number {
    const rx0 = Math.round((region.x) * w), ry0 = Math.round((region.y) * h);
    const rx1 = Math.round((region.x + region.w) * w), ry1 = Math.round((region.y + region.h) * h);
    const ring = Math.max(1, Math.round(0.012 * Math.min(w, h)));
    let sum = 0, n = 0;
    const sample = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = (y * w + x) * 4;
        const r = px[i], g = px[i + 1], b = px[i + 2];
        const dist = Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2]));
        const maxc = Math.max(r, g, b), minc = Math.min(r, g, b);
        const sat = maxc > 0 ? (maxc - minc) / maxc : 0;
        sum += dist * (0.5 + 0.5 * sat);
        n++;
    };
    for (let x = rx0; x <= rx1; x += 2) for (let t = 1; t <= ring; t++) { sample(x, ry0 - t); sample(x, ry1 + t); }
    for (let y = ry0; y <= ry1; y += 2) for (let t = 1; t <= ring; t++) { sample(rx0 - t, y); sample(rx1 + t, y); }
    return n > 0 ? sum / n : 0;
}

/** Decode a frame and score every region's highlight-ness against it in one pass. */
function scoreFrameRegions(px: Uint8ClampedArray, w: number, h: number, regions: FrameBox[]): number[] {
    const bg = sampleFrameBackground(px, w, h);
    return regions.map(r => regionHighlightScore(px, w, h, bg, r));
}

// Which captured frame the crop editor is currently showing.
let _cropFrameIdx = 0;

function setCropBox(box: { x: number; y: number; w: number; h: number }, iw: number, ih: number) {
    const cropBox = document.getElementById('video-crop-box') as HTMLElement | null;
    if (!cropBox) return;
    cropBox.style.display = 'block';
    cropBox.style.left = `${Math.round(box.x * iw)}px`;
    cropBox.style.top = `${Math.round(box.y * ih)}px`;
    cropBox.style.width = `${Math.round(box.w * iw)}px`;
    cropBox.style.height = `${Math.round(box.h * ih)}px`;
}

// Draw an outline over every detected tile. Tapping one snaps the crop box to it.
function renderDetectedTiles(boxes: { x: number; y: number; w: number; h: number }[], iw: number, ih: number) {
    const layer = document.getElementById('crop-detected');
    if (!layer) return;
    layer.innerHTML = '';
    boxes.forEach(b => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'detected-tile';
        el.title = 'Use this tile';
        el.setAttribute('aria-label', 'Use this tile');
        el.style.left = `${b.x * iw}px`;
        el.style.top = `${b.y * ih}px`;
        el.style.width = `${b.w * iw}px`;
        el.style.height = `${b.h * ih}px`;
        el.addEventListener('click', (e) => {
            e.stopPropagation();
            setCropBox(b, iw, ih);
            const st = document.getElementById('crop-status');
            if (st) st.textContent = 'Tile chosen. Check it on another frame, then apply.';
        });
        layer.appendChild(el);
    });
}

/**
 * Decide which import flow fits this capture: reconstruct automatically for a
 * full-page board, or fall through to the existing crop-one-tile-and-pick flow
 * for a conveyor-style capture. Checked across a spread of frames rather than
 * just the first, since one frame alone can be atypical — a title card, a
 * moment mid-transition — and shouldn't decide the whole import.
 */
async function openVideoPicker() {
    if (_videoCandidates.length >= FULL_PAGE_MIN_TILES && await looksLikeFullPageCapture()) {
        const analysis = await reconstructFullPageProject(_videoCandidates, false);
        if (analysis && analysis.stepCount > 0) {
            const note = document.getElementById('fullpage-analysis');
            if (note) {
                note.textContent = `Found ${analysis.regionCount} tile${analysis.regionCount === 1 ? '' : 's'} on the board `
                    + `and worked out ${analysis.stepCount} step${analysis.stepCount === 1 ? '' : 's'} `
                    + `across ${analysis.totalSpan.toFixed(0)}s of video.`;
            }
            document.getElementById('fullpage-picker-overlay')!.style.display = 'flex';
            return;
        }
        // Detected a board shape but couldn't derive a sensible sequence from
        // it (e.g. no highlight signal at all) — the manual flow is the
        // honest fallback rather than a dead end.
    }
    openManualVideoPicker();
}

// Sample a spread of captured frames and vote on whether this looks like a
// full board rather than checking only the first one.
async function looksLikeFullPageCapture(): Promise<boolean> {
    const n = Math.min(_videoCandidates.length, 6);
    const idx = Array.from({ length: n }, (_, i) => Math.floor((i * (_videoCandidates.length - 1)) / Math.max(1, n - 1)));
    let votes = 0;
    for (const i of idx) {
        const im = await loadDataUrlImage(_videoCandidates[i].dataUrl);
        if (im && looksLikeFullPageBoard(detectFrameTiles(im))) votes++;
    }
    return votes >= Math.ceil(n * 0.5);
}

function openManualVideoPicker() {
    // Fresh crop each import.
    _videoCroppedUrls = null;
    const status = document.getElementById('crop-status');
    if (status) status.textContent = '';

    const cropEditor = document.getElementById('video-crop-editor');
    if (cropEditor) {
        cropEditor.style.display = _videoCandidates.length > 0 ? '' : 'none';
        if (_videoCandidates.length > 0) {
            // Open on a frame that actually HAS a tile on it. The first capture is
            // usually the title card — a flat colour with nothing to aim at, which
            // left you positioning the box by guesswork.
            _cropFrameIdx = 0;
            showCropFrame(firstContentfulFrame(), true);
        }
    }

    renderVideoGrid();
    document.getElementById('video-picker-overlay')!.style.display = 'flex';
}

// Index of the first captured frame with real content on it. Falls back to the
// first frame if every capture looks flat.
function firstContentfulFrame(): number {
    let best = 0, bestVal = -1;
    for (let i = 0; i < _videoCandidates.length; i++) {
        const c = _videoCandidates[i].content ?? 1;
        if (c > 0.06) return i;            // first frame with real content wins
        if (c > bestVal) { bestVal = c; best = i; }
    }
    return best;
}

// Put a captured frame in the crop editor. With `autoBox`, the tile region is
// detected and the box placed on it; otherwise the current box is left alone so
// you can step through frames and check your own box against several tiles.
function showCropFrame(idx: number, autoBox: boolean) {
    const cropImg = document.getElementById('video-crop-img') as HTMLImageElement | null;
    const cropBox = document.getElementById('video-crop-box') as HTMLElement | null;
    const cap = document.getElementById('crop-frame-label');
    if (!cropImg || !cropBox || !_videoCandidates.length) return;
    _cropFrameIdx = Math.max(0, Math.min(_videoCandidates.length - 1, idx));
    const cand = _videoCandidates[_cropFrameIdx];
    cropImg.onload = () => {
        const iw = cropImg.clientWidth, ih = cropImg.clientHeight;
        // Detect the tiles on this frame with the app's own detector and offer
        // them as tappable outlines, so choosing one is a tap rather than an
        // exercise in eyeballing a rectangle.
        const found = detectFrameTiles(cropImg);
        renderDetectedTiles(found, iw, ih);
        if (autoBox) {
            const box = bestTileBox(found) || { x: 0.25, y: 0.22, w: 0.5, h: 0.55 };
            setCropBox(box, iw, ih);
        }
        const st = document.getElementById('crop-status');
        if (st) {
            st.textContent = found.length
                ? `Found ${found.length} tile${found.length === 1 ? '' : 's'} on this frame — tap the one you want, or drag the box.`
                : 'No tiles found on this frame — try another frame, or drag the box yourself.';
        }
        if (cap) cap.textContent = `Frame ${_cropFrameIdx + 1} of ${_videoCandidates.length} · ${cand.time.toFixed(1)}s`;
    };
    cropImg.src = cand.dataUrl;
}

// Crop a data URL to a normalized region, returning a new data URL.
function cropDataUrl(dataUrl: string, crop: { x: number; y: number; w: number; h: number }): Promise<string> {
    return new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
            const sw = Math.max(1, crop.w * im.width), sh = Math.max(1, crop.h * im.height);
            const c = document.createElement('canvas');
            c.width = Math.round(sw); c.height = Math.round(sh);
            c.getContext('2d')!.drawImage(im, crop.x * im.width, crop.y * im.height, sw, sh, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/png'));
        };
        im.onerror = () => resolve(dataUrl);
        im.src = dataUrl;
    });
}

/** Decode a data URL to an image, for detection. */
function loadDataUrlImage(dataUrl: string): Promise<HTMLImageElement | null> {
    return new Promise(resolve => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => resolve(null);
        im.src = dataUrl;
    });
}

/**
 * Crop every captured frame to the tile the user picked — finding that tile on
 * each frame rather than stamping one rectangle over all of them.
 *
 * A fixed rectangle only works while the video's layout holds still. It does not:
 * a See Song recording puts one row of tiles on screen, then a canon section
 * splits into two voice rows and the tile moves. The old behaviour cropped every
 * later frame to wherever the tile used to be, which is what produced the
 * tile-inside-a-tile pictures from the canon section onwards.
 *
 * Each frame is detected independently and matched against the chosen box, with
 * a pull towards the previous frame's answer so the crop stays locked to one
 * voice instead of alternating between two near-identical rows. Frames where
 * nothing is found fall back to the fixed rectangle, which is no worse than
 * before.
 */
async function applyVideoCrop() {
    const box = document.getElementById('video-crop-box') as HTMLElement | null;
    const img = document.getElementById('video-crop-img') as HTMLImageElement | null;
    const status = document.getElementById('crop-status');
    if (!box || !img || box.style.display === 'none') return;
    const iw = img.clientWidth, ih = img.clientHeight;
    if (!iw || !ih) return;
    const reference: FrameBox = {
        x: Math.max(0, box.offsetLeft / iw),
        y: Math.max(0, box.offsetTop / ih),
        w: Math.min(1, box.offsetWidth / iw),
        h: Math.min(1, box.offsetHeight / ih),
    };

    const total = _videoCandidates.length;
    const urls: string[] = [];
    let tracked = 0;
    let previous: FrameBox | null = null;
    for (let i = 0; i < total; i++) {
        if (status) status.textContent = `Finding the tile on frame ${i + 1} of ${total}…`;
        const cand = _videoCandidates[i];
        let crop = reference;
        const im = await loadDataUrlImage(cand.dataUrl);
        if (im) {
            const match = matchFrameBox(detectFrameTiles(im), reference, previous);
            if (match) { crop = match; previous = match; tracked++; }
        }
        urls.push(await cropDataUrl(cand.dataUrl, crop));
        // Let the status text actually paint between frames.
        if ((i & 3) === 0) await new Promise(r => setTimeout(r, 0));
    }
    _videoCroppedUrls = urls;
    renderVideoGrid(true);
    if (status) {
        const missed = total - tracked;
        status.textContent = `Cropped ${total} frame${total === 1 ? '' : 's'}. `
            + `Found the tile on ${tracked}`
            + (missed ? `, and used your box for the other ${missed}.` : ' of them.');
    }
}

function resetVideoCrop() {
    _videoCroppedUrls = null;
    const status = document.getElementById('crop-status');
    if (status) status.textContent = 'Using whole frames.';
    renderVideoGrid(true);
}

// Tuned by rendering the app's own full-page-with-highlight output and
// measuring real scores, the same way FRAME_INK_MARGIN was tuned: below this a
// frame with no real highlight (the title card, a settling moment) can win on
// noise alone; the margin over the runner-up guards against two adjacent
// regions scoring near-identically, which a plain top-1 pick would flip
// between frame to frame.
const HIGHLIGHT_MIN_SCORE = 6;
const HIGHLIGHT_MARGIN = 1.15;

/**
 * Reconstruct a project from a full-page video: detect the board's tiles once,
 * then use each captured frame's highlight to derive both the reading order
 * and the timing automatically — the two things a hand-cropped, one-frame-one-
 * tile import can never give you for this kind of source, because the source
 * itself never changes except for where the highlight is.
 *
 * `apply: false` runs detection and scoring only and returns the analysis,
 * without touching app state — used to test the pipeline directly against
 * hand-built or rendered fixtures. `apply: true` installs the result exactly
 * like `createProjectFromVideoFrames` does, then lands in Sync rather than
 * Define/Order, since the reading order and timing are already known —
 * `setupSyncView`'s existing "timings already recorded" branch opens straight
 * into review/fine-tune mode rather than leaving the reconstruction
 * unreviewable.
 */
async function reconstructFullPageProject(
    candidates: { time: number; dataUrl: string }[],
    apply: boolean,
): Promise<{ regionCount: number; stepCount: number; totalSpan: number } | null> {
    if (candidates.length < 2) return null;
    const images = await Promise.all(candidates.map(c => loadDataUrlImage(c.dataUrl)));

    // 1) Detect tile boxes on a spread of frames and union them into one stable
    // board layout — not just one frame, since whichever tile is glowing at
    // that instant is the one most likely to be mis-detected right there.
    const sampleCount = Math.min(candidates.length, 12);
    const sampleIdx = Array.from({ length: sampleCount },
        (_, i) => Math.floor((i * (candidates.length - 1)) / Math.max(1, sampleCount - 1)));
    const perFrameBoxes = sampleIdx.map(i => images[i] ? detectFrameTiles(images[i]!) : []);
    const regions = clusterBoardRegions(perFrameBoxes);
    if (regions.length < FULL_PAGE_MIN_TILES) return null;

    // 2) Score every candidate frame against every region. Per region, also
    // remember whichever frame scored LOWEST for it — the cleanest source for
    // that tile's own crop, since a frame where a tile IS highlighted has the
    // glow baked into its own thumbnail.
    const perFrameScores: number[][] = [];
    const cleanestFrame: number[] = regions.map(() => 0);
    const cleanestScore: number[] = regions.map(() => Infinity);
    for (let i = 0; i < candidates.length; i++) {
        const im = images[i];
        if (!im) { perFrameScores.push(regions.map(() => 0)); continue; }
        const nw = im.naturalWidth || im.width, nh = im.naturalHeight || im.height;
        const fw = Math.min(nw, FRAME_DETECT_W), fh = Math.max(1, Math.round(nh * (fw / nw)));
        const scores = scoreFrameRegions(imagePixels(im, fw, fh), fw, fh, regions);
        perFrameScores.push(scores);
        scores.forEach((s, ri) => { if (s < cleanestScore[ri]) { cleanestScore[ri] = s; cleanestFrame[ri] = i; } });
    }

    // 3) Which region wins each frame, and how confidently. A frame with no
    // real highlight yet (the very start, a settling moment) is skipped rather
    // than forced onto whichever region scored highest on noise alone.
    const winners = perFrameScores.map(scores => {
        let best = -1, bestScore = -Infinity, secondScore = -Infinity;
        scores.forEach((s, i) => {
            if (s > bestScore) { secondScore = bestScore; bestScore = s; best = i; }
            else if (s > secondScore) secondScore = s;
        });
        const confident = bestScore > HIGHLIGHT_MIN_SCORE && bestScore > secondScore * HIGHLIGHT_MARGIN;
        return confident ? best : -1;
    });

    // 4) Collapse consecutive frames pointing at the same region into one
    // reading-order step — a pulsing highlight can trigger several captures
    // for a tile that's only sung once — using the first frame's timestamp as
    // the step's start and the next distinct step's start as its end.
    const steps: { region: number; startTime: number }[] = [];
    for (let i = 0; i < winners.length; i++) {
        if (winners[i] === -1) continue;
        if (steps.length && steps[steps.length - 1].region === winners[i]) continue;
        steps.push({ region: winners[i], startTime: candidates[i].time });
    }
    if (steps.length === 0) return null;

    const totalSpan = candidates[candidates.length - 1].time - candidates[0].time;
    const medianStepGap = (() => {
        const gaps: number[] = [];
        for (let i = 1; i < steps.length; i++) gaps.push(steps[i].startTime - steps[i - 1].startTime);
        if (!gaps.length) return 1.5;
        gaps.sort((a, b) => a - b);
        return gaps[Math.floor(gaps.length / 2)];
    })();

    if (!apply) return { regionCount: regions.length, stepCount: steps.length, totalSpan };

    // 5) Crop each region's cleanest image, lay them out as a normal board
    // page (same synthetic-grid convention as createProjectFromVideoFrames),
    // and stamp the derived reading order + timing.
    const regionUrls = await Promise.all(regions.map((region, ri) => cropDataUrl(candidates[cleanestFrame[ri]].dataUrl, region)));
    const cropped = await Promise.all(regionUrls.map(u => loadDataUrlImage(u)));

    const cols = Math.min(5, regions.length);
    const tileSize = 180, gap = 16, pad = 16;
    const rows = Math.ceil(regions.length / cols);
    const width = pad * 2 + cols * tileSize + (cols - 1) * gap;
    const height = pad * 2 + rows * tileSize + (rows - 1) * gap;
    const bg = document.createElement('canvas'); bg.width = width; bg.height = height;
    const bctx = bg.getContext('2d')!; bctx.fillStyle = '#ffffff'; bctx.fillRect(0, 0, width, height);
    const bgImg = new Image();
    await new Promise<void>(res => { bgImg.onload = () => res(); bgImg.src = bg.toDataURL(); });

    const pageSymbols = cropped.map((im, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        return {
            x: pad + c * (tileSize + gap), y: pad + r * (tileSize + gap),
            width: tileSize, height: tileSize, customImage: im,
        };
    });

    appState.mode = 'karaoke';
    resetIds();
    forgetTilePictures();
    appState.pages = [{ image: bgImg, width, height, symbols: pageSymbols as SymbolTile[], sequence: [] }];
    appState.currentPageIndex = 0;
    appState.globalSequence = steps.map(s => ({ page: 0, sym: s.region }));

    if (_videoAudioFile) {
        appState.files.audioVocal = _videoAudioFile;
        const aurl = createLocalUrl(_videoAudioFile);
        dom.sync.audio.src = aurl;
        if (dom.order.audio) dom.order.audio.src = aurl;
        try {
            const actx = new AudioContext();
            appState.audioBuffer = await actx.decodeAudioData(await _videoAudioFile.arrayBuffer());
            actx.close();
        } catch { /* waveform optional */ }
    }

    buildFlatSymbols();
    steps.forEach((s, i) => {
        const sym = appState.symbols[i];
        if (!sym) return;
        sym.startTime = s.startTime;
        sym.endTime = i + 1 < steps.length ? steps[i + 1].startTime : s.startTime + medianStepGap;
    });

    beginHistory();
    setupSyncView();
    switchView('sync-view');

    return { regionCount: regions.length, stepCount: steps.length, totalSpan };
}

// Drag to move the crop box, or drag a corner handle to resize it. Bound once.
function setupVideoCropEditor() {
    const stage = document.getElementById('video-crop-stage') as HTMLElement | null;
    const box = document.getElementById('video-crop-box') as HTMLElement | null;
    const img = document.getElementById('video-crop-img') as HTMLImageElement | null;
    if (!stage || !box || !img) return;
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    let mode: string | null = null;
    let startX = 0, startY = 0, orig = { l: 0, t: 0, w: 0, h: 0 };

    const onMove = (e: PointerEvent) => {
        if (!mode) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        const iw = img.clientWidth, ih = img.clientHeight, MIN = 20;
        let { l, t, w, h } = orig;
        if (mode === 'move') {
            l = clamp(orig.l + dx, 0, iw - w);
            t = clamp(orig.t + dy, 0, ih - h);
        } else {
            if (mode.includes('e')) w = clamp(orig.w + dx, MIN, iw - orig.l);
            if (mode.includes('s')) h = clamp(orig.h + dy, MIN, ih - orig.t);
            if (mode.includes('w')) { w = clamp(orig.w - dx, MIN, orig.l + orig.w); l = orig.l + orig.w - w; }
            if (mode.includes('n')) { h = clamp(orig.h - dy, MIN, orig.t + orig.h); t = orig.t + orig.h - h; }
        }
        box.style.left = `${l}px`; box.style.top = `${t}px`;
        box.style.width = `${w}px`; box.style.height = `${h}px`;
    };
    const onUp = () => {
        mode = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    };
    stage.addEventListener('pointerdown', (e: PointerEvent) => {
        const handle = (e.target as HTMLElement).closest('.crop-handle') as HTMLElement | null;
        if (handle) mode = handle.dataset.h!;
        else if (box.contains(e.target as Node)) mode = 'move';
        else return;
        e.preventDefault();
        startX = e.clientX; startY = e.clientY;
        orig = { l: box.offsetLeft, t: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    });
}

async function createProjectFromVideoFrames() {
    const checks = Array.from(document.querySelectorAll('#video-frame-grid input[type="checkbox"]')) as HTMLInputElement[];
    // Use the cropped tile images if a crop was applied, else the whole frames.
    const urls = _videoCroppedUrls ?? _videoCandidates.map(c => c.dataUrl);
    const chosenUrls = checks.filter(c => c.checked).map(c => urls[parseInt(c.dataset.idx!)]);
    if (chosenUrls.length === 0) { alert('Pick at least one tile.'); return; }
    document.getElementById('video-picker-overlay')!.style.display = 'none';

    // Load the chosen (optionally cropped) frames as images.
    const imgs = await Promise.all(chosenUrls.map(u => new Promise<HTMLImageElement>((res) => {
        const im = new Image(); im.onload = () => res(im); im.src = u;
    })));

    // Lay them out on a synthetic page as customImage tiles (grid, 4 per row).
    // Tile height follows the captured tile's aspect ratio (uniform across all
    // frames when a crop was applied) so cropped tiles aren't squashed square.
    const cols = Math.min(4, imgs.length);
    const tileW = 220, gap = 20, pad = 20;
    const aspect = imgs[0] && imgs[0].width ? imgs[0].height / imgs[0].width : 1;
    const tileH = Math.round(tileW * Math.min(2.2, Math.max(0.35, aspect)));
    const rows = Math.ceil(imgs.length / cols);
    const width = pad * 2 + cols * tileW + (cols - 1) * gap;
    const height = pad * 2 + rows * tileH + (rows - 1) * gap;
    const bg = document.createElement('canvas'); bg.width = width; bg.height = height;
    const bctx = bg.getContext('2d')!; bctx.fillStyle = '#ffffff'; bctx.fillRect(0, 0, width, height);
    const bgImg = new Image();
    await new Promise<void>(res => { bgImg.onload = () => res(); bgImg.src = bg.toDataURL(); });

    const symbols = imgs.map((im, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        return {
            x: pad + c * (tileW + gap),
            y: pad + r * (tileH + gap),
            width: tileW, height: tileH,
            customImage: im,
        };
    });

    appState.mode = 'karaoke';
    resetIds();
    forgetTilePictures();
    appState.globalSequence = [];
    appState.pages = [{ image: bgImg, width, height, symbols, sequence: [] }];
    appState.currentPageIndex = 0;

    // Wire the extracted audio as the song.
    if (_videoAudioFile) {
        appState.files.audioVocal = _videoAudioFile;
        const aurl = createLocalUrl(_videoAudioFile);
        dom.sync.audio.src = aurl;
        if (dom.order.audio) dom.order.audio.src = aurl;
        try {
            const ctx = new AudioContext();
            appState.audioBuffer = await ctx.decodeAudioData(await _videoAudioFile.arrayBuffer());
            ctx.close();
        } catch { /* waveform optional */ }
    }

    beginHistory();
    releaseVideoFrames();
    // The Define view's slider shows the sensitivity in use, which the crop editor's slider may have changed (KD06).
    syncSensitivitySlider();
    switchView('define-symbols-view');
    setTimeout(() => { resizeCanvas(); drawCanvas(); }, 100);
}

// Minimal WAV (PCM16) encoder for an AudioBuffer.
function audioBufferToWav(buf: AudioBuffer): ArrayBuffer {
    const numCh = Math.min(2, buf.numberOfChannels);
    const sr = buf.sampleRate;
    const len = buf.length;
    const bytes = 44 + len * numCh * 2;
    const ab = new ArrayBuffer(bytes);
    const view = new DataView(ab);
    const wr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    wr(0, 'RIFF'); view.setUint32(4, bytes - 8, true); wr(8, 'WAVE'); wr(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * numCh * 2, true);
    view.setUint16(32, numCh * 2, true); view.setUint16(34, 16, true);
    wr(36, 'data'); view.setUint32(40, len * numCh * 2, true);
    const chans: Float32Array[] = [];
    for (let c = 0; c < numCh; c++) chans.push(buf.getChannelData(c));
    let off = 44;
    for (let i = 0; i < len; i++) {
        for (let c = 0; c < numCh; c++) {
            let s = Math.max(-1, Math.min(1, chans[c][i]));
            view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            off += 2;
        }
    }
    return ab;
}

/** The Upload view's offer of a PDF's whole sheet (src/ui/sheet-offer.ts): what was found outside its pages, and the teacher's choice. */
let sheetOffer: SheetOffer | null = null;

/** A canvas for one PDF page: the page reader (src/runtime/pdf.ts) draws on it. */
function pageCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.height = height;
    canvas.width = width;
    return canvas;
}

/** Open a PDF file for reading its pages. The one place the app opens a PDF. */
async function openPdfFile(file: File): Promise<PdfReader> {
    const arrayBuffer = await file.arrayBuffer();
    const pdfjsLib = await loadPdfjs();
    // pdf.js before 6.2.108 let a crafted PDF run script here (CVE-2024-4367, GHSA-hq66-cqwq-w95j);
    // scripts/check-repo.mjs fails an older pdf.js.
    return openPdf((data) => pdfjsLib.getDocument({ data }), arrayBuffer);
}

/**
 * One page of a board PDF, as the picture a project holds for it. Used to make a
 * project from a PDF and to put a reopened project's pictures back, so both give
 * the same pixels.
 */
async function renderBoardPage(pdf: PdfReader, pageNumber: number, pageBox?: PageBox | null): Promise<{ image: HTMLImageElement; width: number; height: number }> {
    // A page with no page box is drawn by exactly the call it always was.
    const { canvas } = await pdf.renderPage(pageNumber, pageBox
        ? { scale: PDF_PAGE_SCALE, pageBox, createCanvas: pageCanvas }
        : { scale: PDF_PAGE_SCALE, createCanvas: pageCanvas });
    // A canvas the browser cannot encode (empty, or too big) comes out as "data:,", which never loads:
    // waiting only for a load would wait for ever.
    const image = await decodeImage(canvas.toDataURL('image/png')).catch(() => {
        throw new Error('a page of the board could not be drawn; it may be too large for this browser');
    });
    return { image, width: canvas.width, height: canvas.height };
}

/**
 * The pages of a PDF, as the project's pages. `pageBoxes` is the teacher's choice of the whole sheet (KD55): for each
 * page, how much wider than its own area it is read, or null for a page that stays as the PDF shows it.
 */
async function processPdf(file: File, pageBoxes: readonly (PageBox | null)[] | null = null) {
    const pdf = await openPdfFile(file);
    try {
        for (let i = 1; i <= pdf.pageCount; i++) {
            const { image, width, height } = await renderBoardPage(pdf, i, pageBoxes?.[i - 1]);
            appState.pages.push({ image, width, height, symbols: [], sequence: [] });
            dom.loadingMessage.textContent = `Processed page ${i} of ${pdf.pageCount}`;
        }
    } finally {
        // The pages are pictures now; the document is no longer needed.
        await pdf.destroy();
    }
}

// --- View Management ---
function switchView(viewId: string) {
    // Pause audio when switching
    if (dom.order.audio) dom.order.audio.pause();
    if (dom.sync.audio) dom.sync.audio.pause();
    // A recording left for another view ends there, with what was tapped (endRecordingEarly).
    if (viewId !== 'sync-view') endRecordingEarly();

    // Insert mode is an order-stage gesture — leaving the stage disarms it.
    if (viewId !== 'order-view') orderInsertAt = -1;

    Object.values(dom.views).forEach((el: HTMLElement) => el.style.display = 'none');
    dom.views[viewId === 'upload-view' ? 'upload' : 
              viewId === 'loading-view' ? 'loading' :
              viewId === 'define-symbols-view' ? 'define' :
              viewId === 'order-view' ? 'order' :
              viewId === 'sync-view' ? 'sync' : 'result'].style.display = 'block';
    appState.currentView = viewId;
    if (viewId !== 'sync-view' && viewId !== 'result-view') stopShowingSongTiles();
    if (viewId !== 'result-view') { alignPanel?.close(); versionsPanel?.close(); }
    
    // Toggle Mode-Specific UI elements
    if (viewId === 'define-symbols-view') {
        const isBoard = appState.mode === 'board';
        if (dom.define.karaokeTools) dom.define.karaokeTools.style.display = isBoard ? 'none' : 'flex';
        if (dom.define.boardTools) dom.define.boardTools.style.display = isBoard ? 'flex' : 'none';
        dom.define.btnGoOrder.style.display = (isBoard || makeActive) ? 'none' : 'block';

        // Initialise the page indicator (changePage isn't called on first entry).
        if (dom.define.labelPage) {
            dom.define.labelPage.textContent = `Page ${appState.currentPageIndex + 1} / ${appState.pages.length}`;
        }
        // The grid-sensitivity bar (a karaoke-only control) lives outside the
        // tools block now, so toggle it with the mode explicitly.
        const gsBar = document.getElementById('grid-sensitivity-bar');
        if (gsBar) gsBar.style.display = (isBoard || makeActive) ? 'none' : 'flex';
        updateMakeUI();

        setTimeout(resizeCanvas, 50);
    }

    if (viewId === 'order-view') setTimeout(setupOrderView, 50);
    if (viewId === 'sync-view') setupSyncView();
    if (viewId === 'result-view') { shutResultSettings(); setupResultView(); }

    updateStepper(viewId);
    // A maker with its own Undo (Notation's stave) has it on the Define view only: the buttons say which history is here.
    if (makerHistory) updateUndoRedoUI();
}

// --- Workflow Progress Stepper ---
const STEPPER_VIEWS = ['upload-view', 'define-symbols-view', 'order-view', 'sync-view', 'result-view'];

function updateStepper(viewId: string) {
    const stepper = document.getElementById('progress-stepper');
    if (!stepper) return;

    // Board mode has its own short flow (define view only) — the karaoke
    // pipeline stepper would mislead, so hide it.
    if (appState.mode === 'board' || makeActive) {
        stepper.style.display = 'none';
        return;
    }
    stepper.style.display = 'flex';

    const current = STEPPER_VIEWS.indexOf(viewId);
    if (current === -1) return; // loading view etc: keep previous state

    stepper.querySelectorAll('.stepper-step').forEach((btn: Element, i: number) => {
        const b = btn as HTMLButtonElement;
        const isCurrent = i === current;
        b.classList.toggle('active', isCurrent);
        if (isCurrent) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
        b.classList.toggle('done', i < current);
        const dot = b.querySelector('.step-dot');
        if (dot) dot.textContent = i < current ? '✓' : String(i + 1);
        // Completed steps are clickable to jump back — except Upload, which
        // has no safe re-entry path (restarting the project wipes work).
        b.disabled = !(i < current && i > 0);
    });
    stepper.querySelectorAll('.stepper-connector').forEach((line: Element, i: number) => {
        (line as HTMLElement).classList.toggle('done', i < current);
    });
}

// --- Add a custom image as a tile ---

/**
 * Each chosen file read as a picture, in the order given, one after another (so a great many do not all open at once).
 * One that is not a picture is left out, and named.
 */
async function readPictures(files: readonly File[]): Promise<{ pictures: HTMLImageElement[]; unread: string[] }> {
    const pictures: HTMLImageElement[] = [], unread: string[] = [];
    for (const file of files) {
        const img = new Image();
        const read = await new Promise<boolean>((done) => {
            img.onload = () => done(true);
            img.onerror = () => done(false);
            img.src = createLocalUrl(file);
        });
        if (read) pictures.push(img);
        else unread.push(file.name);
    }
    return { pictures, unread };
}

/**
 * The pictures chosen with Upload Image, one or several at once (the chooser took one until 23 December 2026). One
 * picture with one tile selected replaces that tile's picture, as it always did. Otherwise each picture is a new tile,
 * in the order the chooser gives them, and all of them are selected afterwards: several at once never replace
 * anything. The whole of it is one undo step. A file that is not a picture is left out, and a note names it.
 */
async function handleSymbolUpload(fileList: FileList | null) {
    const files = [...(fileList ?? [])];
    if (files.length === 0) return;
    const generation = projectGeneration;
    const { pictures, unread } = await readPictures(files);
    // The page on show once the pictures are read, in the project they were chosen for.
    const page = appState.pages[appState.currentPageIndex];
    // Another project was begun or opened meanwhile: the pictures were chosen for the one before, and are dropped. The
    // chooser is emptied all the same, or choosing the same files for the new project would do nothing and say nothing.
    if (generation !== projectGeneration || !page) { dom.define.inputUploadSymbol.value = ''; return; }

    const chosen = appState.interaction.selectedIndices;
    if (pictures.length === 1 && files.length === 1 && chosen.size === 1) {
        saveHistoryState();
        // Replace the selected tile's picture, keeping its box (already grid-uniform).
        page.symbols[chosen.values().next().value].customImage = pictures[0];
    } else if (pictures.length > 0) {
        // Each is a new tile that matches the existing tiles' size and drops into the next slot of the grid, growing
        // the page downward if needed. The picture keeps its own shape inside the slot (a wide photo is a wide, short
        // box), instead of being stretched to the slot's shape. Where several go is worked out on a copy of the page
        // that holds each one's whole slot: the next slot is then found from the slot before it and not from the
        // picture in it, so pictures of different shapes stand in even rows, and the page is grown once, to hold the
        // lowest of them, before any of them is on it.
        const draft = { ...page, symbols: [...page.symbols] };
        const boxes = pictures.map((img) => {
            const slot = computeGridSlot(draft, pictures.length > 1);
            draft.symbols.push({ ...slot });
            return { box: fitInside(slot, pictureShape(img)), bottom: slot.y + slot.height };
        });
        saveHistoryState();
        await ensurePageCanvasFits(page, Math.max(...boxes.map((b) => b.bottom)));
        endTileDrag();
        chosen.clear();
        boxes.forEach(({ box }, i) => {
            page.symbols.push({ ...box, customImage: pictures[i] });
            chosen.add(page.symbols.length - 1);
        });
    }
    if (pictures.length > 0) {
        resizeCanvas();
        drawCanvas();
        updateToolbarUI();
        saveHistoryState();
    }
    // Several added are said to a reader, who cannot see them arrive; a file left out is said in a note as well.
    const said = [...(pictures.length > 1 ? [`${pictures.length} pictures added as tiles.`] : []), ...(unread.length > 0 ? [unreadSaid(unread)] : [])].join(' ');
    if (unread.length > 0) showSaveNote(said);
    else if (said) sayDone(said);
    dom.define.inputUploadSymbol.value = '';
}

// --- Keep picture shape ---
// A tile that carries a picture of its own has a round toggle over the middle of it while it is the only tile
// selected. On (the default), the box keeps the picture's shape when its corner handle is dragged; off, the box
// is resized freely. src/geometry/keep-shape.ts does the arithmetic.

/** A picture's shape: its width divided by its height (1 for one that cannot say). */
function pictureShape(img: HTMLImageElement): number {
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
}

/**
 * Draw a tile's own picture in a box with the picture's own shape, as large as fits and centred: never stretched
 * (KD52). Every place a tile's own picture is drawn goes through here: the Define and Order views, the Order strip's
 * thumbnails, the steps' pictures (every presentation mode but Follow the sheet), Follow the sheet, the board PDF and
 * the board's images. Where the picture is drawn over the board (`overBoard`), the tile is first made a white card,
 * so what the board had there does not show around a picture of another shape, as a stretched picture used to cover it.
 */
function drawPictureFitted(
    ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, width: number, height: number,
    overBoard = false,
) {
    if (overBoard) {
        const fill = ctx.fillStyle;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, width, height);
        ctx.fillStyle = fill;
    }
    const r = fitInside({ x, y, width, height }, pictureShape(img));
    ctx.drawImage(img, r.x, r.y, r.width, r.height);
}
/**
 * drawPictureFitted, at the quality the browser's own image decoder scales a picture down at (slice B2). Drawing a
 * decoded picture on a canvas scales it with a plainer filter, whatever smoothing the canvas is asked for (Chromium
 * draws the same pixels at every setting), and a phone photo drawn a tenth of its size breaks up its thin lines. Drawn
 * on whole pixels (the picture moves by half a pixel at most), so it is not scaled twice. A picture no larger than its
 * place, or a browser that cannot scale it this way, is drawn by drawPictureFitted.
 */
async function drawPictureFittedFine(
    ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, width: number, height: number,
): Promise<void> {
    const r = fitInside({ x, y, width, height }, pictureShape(img));
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (img.naturalWidth > w && img.naturalHeight > h && typeof createImageBitmap === 'function') {
        try {
            const scaled = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
            ctx.drawImage(scaled, Math.round(r.x), Math.round(r.y));
            scaled.close();
            return;
        } catch {
            // Drawn on the canvas instead, below.
        }
    }
    ctx.imageSmoothingQuality = smoothingFor(img, r.width, r.height);
    drawPictureFitted(ctx, img, x, y, width, height);
}
const keepsShape = (s: SymbolTile) => !!s.customImage && s.keepShape !== false;
const boxOf = (s: SymbolTile): Box => ({ x: s.x, y: s.y, width: s.width, height: s.height });
/** Where the selected tiles were, and where the pointer was, when a resize began (for the tiles that keep their shape). */
let resizeOrigin: { x: number; y: number; boxes: Map<number, Box> } | null = null;

/** The one selected tile, if it carries a picture of its own (the only tile the toggle is for). */
function keepShapeTile(): { tile: SymbolTile; page: ProjectPage } | null {
    const page = appState.pages[appState.currentPageIndex];
    if (!page || appState.interaction.selectedIndices.size !== 1) return null;
    const tile = page.symbols[appState.interaction.selectedIndices.values().next().value as number];
    return tile && tile.customImage ? { tile, page } : null;
}

/** Show the toggle over the middle of the selected picture tile (just above it when the tile is small), or hide it. */
function positionKeepShapeToggle() {
    const button = document.getElementById('btn-keep-shape') as HTMLButtonElement | null;
    const canvas = dom.define.canvas;
    if (!button || !canvas) return;
    const hit = keepShapeTile();
    const page = appState.pages[appState.currentPageIndex];
    if (!hit || !page || !(page.width > 0)) { button.hidden = true; return; }
    const on = hit.tile.keepShape !== false;
    button.hidden = false;
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Keep picture shape: on' : 'Keep picture shape: off';
    // Only when it changes: a redraw between a press and its release (a window-level mouseup redraws the canvas) must not
    // replace the picture the pointer went down on, or the browser has no element to deliver the click to.
    const icon = on ? 'shape-locked' : 'shape-free';
    if (button.dataset.icon !== icon) { button.dataset.icon = icon; button.innerHTML = pi(icon); }
    const shown = canvas.getBoundingClientRect().width / page.width;   // screen pixels for one page pixel
    const size = button.offsetWidth || 44;
    const cx = canvas.offsetLeft + (hit.tile.x + hit.tile.width / 2) * shown;
    const cy = canvas.offsetTop + (hit.tile.y + hit.tile.height / 2) * shown;
    const small = Math.min(hit.tile.width, hit.tile.height) * shown < 72;
    button.style.left = `${Math.round(cx - size / 2)}px`;
    button.style.top = `${Math.round(small ? canvas.offsetTop + hit.tile.y * shown - size - 6 : cy - size / 2)}px`;
}

function toggleKeepShape() {
    const hit = keepShapeTile();
    if (!hit) return;
    const { tile } = hit;
    saveHistoryState();   // as the box is now (a free resize before this takes no snapshot of its own), so Undo comes back to it
    if (tile.keepShape === false) {
        tile.keepShape = true;
        // Turning it on makes the box the picture's shape, inside the box it had.
        Object.assign(tile, fitInside(boxOf(tile), pictureShape(tile.customImage as HTMLImageElement)));
    } else {
        tile.keepShape = false;
    }
    drawCanvas();
    saveHistoryState();
}

// Work out where a newly-added tile should go so it is uniform with the grid:
// same size as the typical existing tile, and in the next reading-order slot
// (continue the current row, or start a new one). Falls back to a sensible box
// when the page has no tiles yet.
// `together` is for several pictures added at once (handleSymbolUpload). One at a time, a row is as long as the longest
// row so far, so a lone tile is a full row and the next goes under it. Several at once on such a page would stand in
// one column, down a page grown to hold them: together, a row holds as many as fit across the page as well
// (rowAcross, src/geometry/grid-slots.ts), and never fewer than the longest row there; and the tiles there are read as
// slots (below). A picture added on its own to a board of pictures that already stand side by side goes where one
// added with others would, so one more after several is on their rows and not beside them.
// Whichever way, a slot never runs off the page's right edge: it starts the next row instead.
function computeGridSlot(page: Pick<ProjectPage, 'symbols' | 'width' | 'height'>, together = false): { x: number; y: number; width: number; height: number } {
    const syms = page.symbols;
    const med = (arr: number[]) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

    if (syms.length === 0) {
        const w = Math.round(Math.min(220, page.width * 0.28));
        return { x: Math.round(page.width * 0.05), y: Math.round(page.height * 0.05), width: w, height: w };
    }

    const w = Math.round(med(syms.map(s => s.width)));
    const h = Math.round(med(syms.map(s => s.height)));
    const rowThresh = Math.max(20, h * 0.6);
    type Tile = { x: number; y: number; width: number; height: number };
    // Cluster tiles into rows by vertical centre.
    const rowsOf = (boxes: readonly Tile[]) => {
        const rows: { cy: number; items: Tile[] }[] = [];
        [...boxes].sort((a, b) => (a.y + a.height / 2) - (b.y + b.height / 2)).forEach(s => {
            const cy = s.y + s.height / 2;
            let row = rows.find(r => Math.abs(r.cy - cy) <= rowThresh);
            if (!row) { row = { cy, items: [] }; rows.push(row); }
            row.items.push(s);
            row.cy = row.items.reduce((a, it) => a + (it.y + it.height / 2), 0) / row.items.length;
        });
        rows.forEach(r => r.items.sort((a, b) => a.x - b.x));
        return rows;
    };
    // Pictures in rows across the page: several added at once, or one more on a board of pictures that already stand
    // side by side (which only several at once, or a hand, puts them).
    const across = together || (syms.every(s => s.customImage) && rowsOf(syms).some(r => r.items.length > 1));
    // Then a tile with a picture of its own counts as the slot it stands in the middle of, and not as its own box:
    // such a picture is centred in its slot and may be narrower or shorter than it, so pictures added in a second lot
    // line up with those of the first. A tile cut from the sheet is its own box, as every tile is otherwise.
    const tiles: Tile[] = across
        ? syms.map(s => (s.customImage ? { x: s.x + (s.width - w) / 2, y: s.y + (s.height - h) / 2, width: w, height: h } : s))
        : syms;
    // The tile each of those stands for. A picture's own box can be bigger than the slot it is read as: its lot's slots
    // were bigger than the slots are now (three in a row, one of them square: the middle height is then a wide one's).
    // So a new slot is kept clear of the boxes themselves as well: right of every box in the row it joins, under every
    // box of the row above it, and, whatever the page holds, on no tile at all (slotClearOf). Where the tiles are
    // their own boxes none of this changes anything.
    const boxed = new Map(tiles.map((t, i) => [t, syms[i]] as const));
    const own = (t: Tile): Tile => boxed.get(t) ?? t;

    const rows = rowsOf(tiles);
    const gridLeft = Math.min(...tiles.map(s => s.x));
    const gapsX: number[] = [];
    rows.forEach(r => { for (let i = 1; i < r.items.length; i++) gapsX.push(r.items[i].x - (r.items[i - 1].x + r.items[i - 1].width)); });
    const gapX = gapsX.length ? Math.max(0, med(gapsX)) : Math.round(w * 0.12);
    const longest = Math.max(...rows.map(r => r.items.length));
    const maxCols = across ? rowAcross(page.width, gridLeft, w, gapX, longest) : longest;

    let gapY = Math.round(h * 0.15);
    if (rows.length >= 2) {
        const a = rows[rows.length - 2], b = rows[rows.length - 1];
        const aBot = Math.max(...a.items.map(s => s.y + s.height));
        const bTop = Math.min(...b.items.map(s => s.y));
        gapY = Math.max(0, Math.round(bTop - aBot));
    }

    const lastRow = rows[rows.length - 1];
    // A box that reaches past the slot it is read as is cleared by the space between slots, or by the usual space where
    // the page's own is wider, and by a whole pixel at the least; a box inside its slot changes nothing here.
    const past = (edge: number, reach: number, gap: number, usual: number) => Math.max(Math.round(edge + gap), across ? Math.ceil(reach + Math.min(gap, usual)) : -Infinity);
    const clear = (slot: Tile) => (across ? slotClearOf(slot, syms.map(boxOf), { x: Math.round(gridLeft), gap: gapY }) : slot);
    // Row full → start a new row aligned to the grid's left edge.
    const newRow = () => {
        const lastBot = Math.max(...lastRow.items.map(s => s.y + s.height));
        const reach = Math.max(...lastRow.items.map(s => own(s).y + own(s).height));
        return clear({ x: Math.round(gridLeft), y: past(lastBot, reach, gapY, Math.round(h * 0.15)), width: w, height: h });
    };
    if (lastRow.items.length >= maxCols) return newRow();
    // Room in the current row → place to the right of the last tile, unless that is off the page.
    const li = lastRow.items[lastRow.items.length - 1];
    const reach = Math.max(...lastRow.items.map(s => own(s).x + own(s).width));
    const next = { x: past(li.x + li.width, reach, gapX, Math.round(w * 0.12)), y: Math.round(lastRow.items[0].y), width: w, height: h };
    return next.x + w > page.width ? newRow() : clear(next);
}

// Grow the page's background canvas downward (white) if a tile would fall below
// it, so newly-added grid tiles stay visible.
async function ensurePageCanvasFits(page: ProjectPage, neededBottom: number) {
    if (neededBottom <= page.height) return;
    const newH = Math.ceil(neededBottom + page.height * 0.02);
    const c = document.createElement('canvas');
    c.width = page.width; c.height = newH;
    const ctx = c.getContext('2d');
    if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, page.width, newH);
        ctx.drawImage(page.image, 0, 0);
    }
    const img = new Image();
    await new Promise<void>(r => { img.onload = () => r(); img.src = c.toDataURL(); });
    page.image = img;
    page.height = newH;
    invalidatePageBoxes(appState.currentPageIndex);
}

// --- Define Symbols Logic ---
function changeZoom(delta: number) {
    appState.interaction.zoomLevel = Math.max(0.5, Math.min(3.0, appState.interaction.zoomLevel + delta));
    resizeCanvas(); drawCanvas();
}
function changePage(delta: number) {
    const newIndex = appState.currentPageIndex + delta;
    if (newIndex >= 0 && newIndex < appState.pages.length) {
        appState.currentPageIndex = newIndex;
        appState.interaction.selectedIndices.clear();
        updateToolbarUI();
        dom.define.labelPage.textContent = `Page ${newIndex + 1} / ${appState.pages.length}`;
        dom.order.labelPage.textContent = `Page ${newIndex + 1} / ${appState.pages.length}`;
        resizeCanvas(); drawCanvas();
    }
}
// --- Make your own board (a tray of an area's cards) ---
// A version of the app (/resource-creator-<area>/) starts on a blank board: the Define view shows a
// tray of that area's cards (src/workspace/make-board.ts, fetched only then) and the page's grid as faint guides. A card
// from the tray becomes a picture tile in the next empty slot. Everything after Define is the ordinary production line.

/** True while a board is being made from an area's cards (a project begun some other way turns it off). */
let makeActive = false;
type HearsOpened = Parameters<MakeDoor['onOpened']>[0];
/** A project opened before the board maker could hear of it: its script, or the cards of its tray, were still on their way. */
let openedEarly: Parameters<HearsOpened>[0] | null = null;
/** The board maker hears each project that opens (src/workspace/make-board.ts): a board made from cards comes back as it was made. */
let madeOpened: HearsOpened | null = (opened) => { openedEarly = opened; };
/** True while the project that opens is the open one's video made again by a board maker (`MakeDoor.openDoor(true)`). */
let openingAgain = false;
/**
 * The Undo and Redo of a maker that writes its board on a page of its own (Notation's stave, src/workspace/stave-maker.ts),
 * which the app bar's buttons and Ctrl+Z take on the Define view; null for every other maker and for See Song.
 */
let makerHistory: MakerHistory | null = null;
/** The maker's own history where it is the one in use: on the Define view. */
const makerHistoryHere = (): MakerHistory | null => (appState.currentView === 'define-symbols-view' ? makerHistory : null);
/**
 * Which version of the app this address is: /resource-creator-rhythm/ is the Rhythm version (the board maker, with the
 * tray of Rhythm cards), /resource-creator/ is the main app (null). The version is the address, so Back and Start over
 * stay in it, and a version has no Set Order or Sync step: the tempo does their job.
 */
const makeVariant: string | null = /^\/resource-creator-([a-z]+)\//.exec(location.pathname)?.[1] ?? null;

// Whatever was in this tab before, it is this page's now: a board sent to Ensemble does not come here.
leaveEnsembleTab();

/** A part of a piece that is open on this Create page, as its maker says (`MakeDoor.partOpen`); null for a board of its own. */
let partOnPage: Parameters<MakeDoor['partOpen']>[0] = null;
/** The page's place in the site as it is now: with a part open on it, its way back is to the part's piece. */
const placeHere = (): Place => (partOnPage === null ? placeOf(makeVariant) : withPart(placeOf(makeVariant), partOnPage.name));

/**
 * The page as the version of the app its address is (src/teach/place.ts): what the tab says, the app bar's way back and
 * its way across to the section's Resources, a Create page's own heading over its board, and the guide Help opens.
 * See Song's are written in the page; a Create page's replace them here, as the page starts, and again where a part of a
 * piece is opened on it.
 */
function showPlace(place: Place) {
    document.title = place.title;
    const fill = (a: HTMLAnchorElement | null, link: PlaceLink | null) => {
        if (!a) return;
        a.hidden = link === null;
        if (link === null) return;
        a.href = link.href;
        a.title = link.says;
        a.setAttribute('aria-label', link.says);
        a.dataset.leave = link.goesTo;   // what the question before leaving work calls it
        const word = a.querySelector('.ctl-label');
        if (word) word.textContent = link.word;
    };
    fill(document.querySelector<HTMLAnchorElement>('#place-back'), place.back);
    fill(document.querySelector<HTMLAnchorElement>('#place-across'), place.across);
    // A Create page's way back is to its section, and carries the section's own picture (the start menu's card for
    // it), as the way across carries Resources'; from a part of a piece it is to Ensemble, and carries Ensemble's. See
    // Song's own way back, to the menu, keeps the drawing of a way out.
    if (place.section !== null) {
        const picture = document.createElement('img');
        picture.className = 'pi';
        picture.src = partOnPage === null ? SECTION_PICTURES[place.section] : ENSEMBLE_PICTURE;
        picture.alt = '';
        // Not to be dragged by itself: a picture dragged carries its file, and the board takes a file dropped on it.
        picture.draggable = false;
        document.querySelector('#place-back .pi')?.replaceWith(picture);
    }
    if (place.heading !== null) {
        const head = document.querySelector('#define-symbols-view .stage-head');
        const title = head?.querySelector('h2'), helper = head?.querySelector('.helper-text');
        if (title) title.textContent = place.heading;
        if (helper && place.helper !== null) helper.textContent = place.helper;
        // The stave's page shows no heading (the stave has the page to itself); its hidden one names the page all the same.
        for (const t of document.querySelectorAll('#guide-cards-title, #guide-stave-title, #stave-title, #make-title')) t.textContent = place.heading;
        // A board of cards shows no heading row (showMakeLayout): what it said to do is still said to a reader, from the tray.
        const said = document.getElementById('make-helper');
        if (said && place.helper !== null) said.textContent = place.helper;
    }
    if (place.words !== null) {
        // The page's own words where See Song's would be wrong: Start Over's hint, the rail's Delete, and the panel for a
        // picture of one's own.
        document.querySelector<HTMLElement>('#reset-button')?.setAttribute('title', place.words.startOver.hint);
        document.querySelector<HTMLElement>('#btn-delete-symbol')?.setAttribute('title', place.words.remove.hint);
        const panel = document.querySelector('#define-symbols-view .head-details');
        const name = panel?.querySelector('summary')?.lastChild;
        if (name && name.nodeType === Node.TEXT_NODE) name.textContent = place.words.ownPicture.name;
        const about = panel?.querySelector('.head-details-body p');
        if (about) about.textContent = place.words.ownPicture.about;
        // The same, for the side tool a board of cards has in that panel's place.
        const tool = document.getElementById('make-own-picture');
        if (tool) { tool.title = place.words.ownPicture.name; tool.setAttribute('aria-label', place.words.ownPicture.name); }
        ownPictureAbout = place.words.ownPicture.about;
    }
    for (const guide of document.querySelectorAll<HTMLElement>('#global-help-panel .guide')) guide.hidden = guide.dataset.guide !== place.guide;
}

/**
 * A blank white page of the given size, as the page image a board with nothing behind it has. The browser takes a moment
 * to make one, so the last is kept: every blank page of a board can be the same sheet. Undo and Redo put a board back page
 * by page, and what is pressed while they wait for a sheet (Save, Video, PDF) has only the pages there are so far; the grid
 * of one card a page can bring sixty back in one step.
 *
 * It is drawn. Where the browser has nothing to draw it on, or no picture to give of it (a tablet with no memory left), it
 * is described to the browser instead, which takes none. A sheet that could not be had stopped Undo between two pages, and
 * the cards of those still to come were gone from the board and from what was saved then; Add page did nothing.
 */
let blankSheet: { readonly width: number; readonly height: number; readonly image: Promise<HTMLImageElement> } | null = null;
function blankPageImage(width: number, height: number): Promise<HTMLImageElement> {
    if (blankSheet?.width === width && blankSheet.height === height) return blankSheet.image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, width, height); }
    const described = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="white"/></svg>`)}`;
    const image = decodeImage(ctx ? canvas.toDataURL() : described).catch(() => decodeImage(described));
    blankSheet = { width, height, image };
    image.catch(() => { blankSheet = null; });   // the next one asked for is tried again (and one made ready ahead may fail)
    return image;
}

function updatePageLabels() {
    const text = `Page ${appState.currentPageIndex + 1} / ${appState.pages.length}`;
    if (dom.define.labelPage) dom.define.labelPage.textContent = text;
    if (dom.order.labelPage) dom.order.labelPage.textContent = text;
}

/** What the Define view offers for making a board: Add page (also for a printable board), the tray while one is in use, and none of the tools that are for an uploaded sheet. */
function updateMakeUI() {
    const add = document.getElementById('btn-add-page') as HTMLButtonElement | null;
    if (add) add.hidden = !(makeActive || appState.mode === 'board');
    // A board made from cards has the printable-board downloads too, but not "Add an empty tile": a slot is filled from the tray.
    const boardTools = document.getElementById('board-tools');
    const addTile = document.getElementById('btn-add-tile');
    if (boardTools && appState.mode !== 'board') boardTools.style.display = makeActive ? 'flex' : 'none';
    if (addTile) addTile.hidden = makeActive;
    // Nor See Song's two tools for a sheet that was uploaded. Fill reads the tiles again from the page's picture, and the
    // page under a board of cards is blank, so it took every card off without a word (KD106); Match picks the tiles of
    // one colour, and every card stands on the same white page.
    for (const id of ['btn-autocomplete-grid', 'btn-select-matching-color']) {
        const tool = document.getElementById(id);
        if (tool) tool.hidden = makeActive;
    }
    const tray = document.getElementById('resource-tray');
    const controls = document.getElementById('make-controls');
    // The tray is filled once it holds a card: the Pentatonic box at its end is there from the start, and is not one.
    const filled = !!tray?.querySelector('.tray-card');
    if (tray && !makeActive) tray.hidden = true;
    else if (tray && filled) tray.hidden = false;
    // The controls are shown once the maker has filled the tray (it fills the tray, then shows them), and only while a board is being made.
    if (controls) controls.hidden = !(makeActive && filled);
    showMakeLayout();
}

/** What the panel for a picture of one's own says of it on this page (showPlace): told when the side tool is pressed. */
let ownPictureAbout = '';

/**
 * A board of cards on show (the Define view, its tray filled) has the page laid out for it, as the owner drew it on
 * 22 December 2026, so that the paper has the most of the window: `body.make-cards`, and the rules under that name in
 * the page's styles. There the heading over the stage, the page's caption, the side tools' three page buttons and the
 * bar under the stage are not shown; the makers' own strip and side tool stand in for them, and call what they call.
 * Off at any other time: another view, See Song's own Refine Grid, the stave.
 */
function showMakeLayout() {
    const view = document.getElementById('define-symbols-view');
    // A board of cards is being made once the maker has filled the tray.
    const made = makeActive && !!document.querySelector('#resource-tray .tray-card');
    // The strip of pages under the tray and the side tool for a picture of one's own are shown with the tray.
    for (const id of ['make-pages', 'make-own-picture']) {
        const own = document.getElementById(id);
        if (own) own.hidden = !made;
    }
    const onShow = view?.style.display === 'block';
    document.body.classList.toggle('make-cards', made && onShow);
    // A part of a piece is open, on either kind of board: its name is in the bar, over its board and over its video.
    document.body.classList.toggle('has-part', partOnPage !== null);
    showMakePages();
}
// The page shows a view by writing its style, and the maker fills the tray when its cards are ready: the layout follows
// the Define view coming and going, and the tray being filled.
{
    const view = document.getElementById('define-symbols-view'), tray = document.getElementById('resource-tray');
    if (view) new MutationObserver(showMakeLayout).observe(view, { attributes: true, attributeFilter: ['style'] });
    if (tray) new MutationObserver(showMakeLayout).observe(tray, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    // The page is drawn to the size of its frame when the window changes size. Here the frame also changes size when the
    // layout comes on, or a row over the tray comes and goes: the page is drawn again to it then, a frame later.
    const frame = document.getElementById('define-canvas-container');
    let drawing = 0;
    if (frame) new ResizeObserver(() => {
        if (!document.body.classList.contains('make-cards')) return;
        cancelAnimationFrame(drawing);
        drawing = requestAnimationFrame(resizeCanvas);
    }).observe(frame);
}

/**
 * The strip of pages: its count is the page's own caption, and a way that leads nowhere is marked so (it stays in reach
 * of Tab, and does nothing, as the side tools' own did).
 */
function showMakePages() {
    const count = document.getElementById('make-page-count'), own = document.getElementById('page-indicator');
    if (count && own) count.textContent = own.textContent;
    const at = appState.currentPageIndex, last = appState.pages.length - 1;
    document.getElementById('make-prev')?.setAttribute('aria-disabled', String(at <= 0));
    document.getElementById('make-next')?.setAttribute('aria-disabled', String(at >= last));
    // A grid is chosen on the board on show: not while its video is, nor on a page that a file has opened elsewhere.
    gridShown?.(document.body.classList.contains('make-cards') && canChooseGrid() ? boardGrid() : null, projectGeneration);
}
{
    const own = document.getElementById('page-indicator');
    if (own) new MutationObserver(showMakePages).observe(own, { childList: true, characterData: true, subtree: true });
    // A way between pages: the page is turned (See Song's own function), and the page now on show is said, as a page
    // added is. A way that leads nowhere turns nothing and says nothing.
    const turnPage = (by: number) => {
        const from = appState.currentPageIndex;
        changePage(by);
        if (appState.currentPageIndex !== from) announceMake(`Page ${appState.currentPageIndex + 1} of ${appState.pages.length}.`);
    };
    document.getElementById('make-prev')?.addEventListener('click', () => turnPage(-1));
    document.getElementById('make-next')?.addEventListener('click', () => turnPage(1));
    document.getElementById('make-add-page')?.addEventListener('click', () => { addBlankPage(); });
    // A picture of one's own: what the heading's panel said of it is told as the pictures are chosen (it stays in sight
    // until the next press), in a chooser of the board's own, which takes several at once.
    const files = document.getElementById('make-own-picture-files') as HTMLInputElement | null;
    document.getElementById('make-own-picture')?.addEventListener('click', () => {
        if (ownPictureAbout) tellMake(ownPictureAbout);
        files?.click();
    });
    files?.addEventListener('change', () => {
        const chosen = [...(files.files ?? [])];
        files.value = '';   // so the same pictures can be chosen again
        void addOwnPictures(chosen);
    });
}

/**
 * Pictures of the person's own on a board of cards, one or several chosen at once. Each is a new tile in the next empty
 * slot, as a card from the tray is, fitted inside it in its own shape; when every slot is taken the rest go on new
 * pages, so none is left out for want of room. Nothing is replaced. Until 23 December 2026 this tool pressed See Song's
 * own, which changes the picture of a tile that is selected, and the card last placed is always selected: a picture
 * "added" took that card's place without a word, a second picture took the first one's, and on an empty board the
 * picture stood off the page's slots (KD112). The whole of it is one undo step. A file that is not a picture is left
 * out and named.
 */
async function addOwnPictures(files: readonly File[]) {
    if (files.length === 0 || !makeActive) return;
    const generation = projectGeneration;
    if (files.length > 1) tellMake(`Adding ${files.length} pictures…`);
    const { pictures, unread } = await readPictures(files);
    const size = appState.pages[0];
    const paper = size && await blankPageImage(size.width, size.height);   // one sheet of it does for every page they need
    if (generation !== projectGeneration || !makeActive || !paper) return;

    // From here there is nothing to wait for: they go on the board as it is now, on the grid it has now.
    const cells = boardCells(boardGrid());
    const slots = nextFreeSlots(cells, pageBoxes(), appState.currentPageIndex, pictures.length);
    const pagesBefore = appState.pages.length, ranOn = whichRunOn(pageBoxes(), boardGrid());
    if (slots.length > 0) {
        saveHistoryState();
        slots.forEach((slot, i) => {
            while (appState.pages.length <= slot.page) appState.pages.push({ image: paper, width: size.width, height: size.height, symbols: [], sequence: [] });
            appState.pages[slot.page].symbols.push({ ...fitInside(cells[slot.cell], pictureShape(pictures[i])), customImage: pictures[i] });
        });
        // A page begun here runs on from the one before it, which was full.
        if (appState.pages.length > pagesBefore) {
            appState.gridConfig = withGrid(appState.gridConfig, { ...boardGrid(), runsOn: [...ranOn, ...Array<boolean>(appState.pages.length - pagesBefore).fill(true)] });
        }
        // The page the first of them went to is shown, with the pictures put on it selected.
        const shown = appState.pages[slots[0].page].symbols.length, here = slots.filter((slot) => slot.page === slots[0].page).length;
        appState.currentPageIndex = slots[0].page;
        endTileDrag();
        appState.interaction.selectedIndices.clear();
        for (let i = shown - here; i < shown; i++) appState.interaction.selectedIndices.add(i);
        updatePageLabels();
        updateToolbarUI();
        resizeCanvas(); drawCanvas();
        saveHistoryState();
    }
    const said = ownPicturesSaid({
        placed: slots.map((slot) => ({ page: slot.page + 1, slot: slot.cell + 1 })), slots: cells.length,
        pagesBefore, pagesNow: appState.pages.length, shown: appState.currentPageIndex + 1, unread,
    });
    if (said.inSight) tellMake(said.text);
    else announceMake(said.text);
}

/** The grid the board is on: how many cards go across its page and how many down, and which of its pages run on (src/geometry/board-grid.ts). */
const boardGrid = (): BoardKept => gridOf(appState.gridConfig);
/** Every page's tiles, as boxes in the page's own pixels. */
const pageBoxes = (): Box[][] => appState.pages.map((p) => p.symbols.map(boxOf));

/**
 * The tile of the board each entry of the song's list was made from: its step's, or (an order nobody set has no steps) the
 * one it is named after. Undefined for one whose tile has gone.
 */
function songTiles(): (SymbolTile | undefined)[] {
    const steps = new Map(appState.globalSequence.map((step) => [step.id, step]));
    return appState.symbols.map((entry) => {
        const step = entry.occurrenceId ? steps.get(entry.occurrenceId) : undefined;
        if (step) return appState.pages[step.page]?.symbols[step.sym];
        return entry.id ? appState.pages[entry.pageIndex ?? -1]?.symbols.find((tile) => tile.id === entry.id) : undefined;
    });
}

/** The grids chosen on the board (src/teach/lay-again.ts), and the project it is in: another project's begins anew. */
let gridsChosen = { generation: -1, tried: new GridsTried() };
function gridsTried(): GridsTried {
    if (gridsChosen.generation !== projectGeneration) gridsChosen = { generation: projectGeneration, tried: new GridsTried() };
    return gridsChosen.tried;
}
/** Who hears Undo and Redo, once the board is as they put it back (the word box). */
let boardPutBack: (() => void) | null = null;
/** Undo or Redo has put the board back: the page to look at where it is on another grid now, null where it is on the one it was on. */
function pageOfGridPutBack(): number | null {
    boardPutBack?.();
    return gridsTried().putBack({ pages: pageBoxes(), grid: boardGrid() });
}
/** Who hears the grid as the strip of pages shows the board (the Grid button). */
let gridShown: Parameters<MakeDoor['onGrid']>[0] | null = null;
/**
 * Whether the board can be put on another grid: its pages are blank paper of the size a board is made on, and each of its
 * tiles has a picture of its own, as a card has. A project can be opened on any page, and these stay as they are: a sheet
 * that was uploaded, whose tiles are windows on the page's picture, or were each put over their own place on it; a tune
 * written on the stave, whose tiles are its line and that line's beats; and a page of another size, as one made from a
 * video is, where a place of the grid could be off the page.
 */
function canChooseGrid(): boolean {
    const board = boardNeedsOfApp();
    return !isStaveBoard() && appState.pages.every((page, i) => page.width === BOARD_GRID.width && page.height === BOARD_GRID.height
        && !page.source && boardFilesOf(board, [i]).length === 0 && page.symbols.every((tile) => !!tile.customImage));
}

/**
 * The board on another grid, with the cards already on it laid again in their order (one undo step). A video made from it
 * keeps its order, its timings and its marks: each step, and each entry of the song's list, goes with its own tile.
 */
function chooseBoardGrid(to: BoardGrid): void {
    const before = appState.pages, tileOf = songTiles();
    // Only on the board on show: a square can be pressed while its video is being made, or a file opened.
    if (!document.body.classList.contains('make-cards') || !canChooseGrid()) return;
    void blankPageImage(before[0].width, before[0].height);   // for Undo, which may need more pages than there are
    const chosen = gridsTried().choose({ pages: pageBoxes(), grid: boardGrid(), current: appState.currentPageIndex }, to);
    saveHistoryState();
    const went = new Map<SymbolTile, { page: number; sym: number }>();
    appState.pages = chosen.pages.map((laid, page) => ({
        ...(before[page] ?? before[0]), sequence: [],   // a page more is the same blank paper
        symbols: laid.map(({ page: was, tile, box }, sym) => {
            const symbol = before[was].symbols[tile];
            went.set(symbol, { page, sym });
            return Object.assign(symbol, box);
        }),
    }));
    appState.globalSequence = appState.globalSequence.flatMap((step) => {
        const at = went.get(before[step.page]?.symbols[step.sym]);
        return at ? [{ ...step, ...at }] : [];
    });
    appState.symbols.forEach((entry, i) => {
        const tile = tileOf[i], at = tile && went.get(tile);
        if (at) Object.assign(entry, boxOf(tile), { pageIndex: at.page });
    });
    appState.gridConfig = withGrid(appState.gridConfig, { ...to, runsOn: chosen.runsOn });
    appState.currentPageIndex = chosen.current;
    appState.interaction.selectedIndices.clear();
    updatePageLabels();
    updateToolbarUI();
    resizeCanvas(); drawCanvas();
    saveHistoryState();
    const cards = went.size, pages = appState.pages.length;
    announceMake(`Grid: ${to.across} across, ${to.down} down.${cards > 0 ? ` ${cards} ${cards === 1 ? 'card' : 'cards'} on ${pages} ${pages === 1 ? 'page' : 'pages'}.` : ''}`);
}

/** A blank page like the others, after the last one, and the Define view moved to it (one undo step). */
async function addBlankPage() {
    const first = appState.pages[0];
    if (!first) return;
    const image = await blankPageImage(first.width, first.height);
    saveHistoryState();
    appState.pages.push({ image, width: first.width, height: first.height, symbols: [], sequence: [] });
    appState.currentPageIndex = appState.pages.length - 1;
    appState.interaction.selectedIndices.clear();
    updatePageLabels();
    updateToolbarUI();
    resizeCanvas(); drawCanvas();
    saveHistoryState();
    announceMake(`Page ${appState.pages.length} added.`);
}

function announceMake(text: string) {
    const live = document.getElementById('resource-live');
    if (live) { live.textContent = ''; live.textContent = text; }
    // The next thing said takes away what was shown for the last (tellMake).
    hideMakeNotice();
}

/**
 * What a board of cards says that has nothing else to show for it (a refusal, a fault): read out as everything it says
 * is, and shown under the strip of pages, over the head of the board, until the next thing is said or the
 * next press or key. It has no clock: it goes when the person does something. It was read out and never shown (KD109), so
 * Make my video on an empty board did nothing a sighted teacher could see.
 */
function tellMake(text: string) {
    announceMake(text);
    const notice = document.getElementById('make-notice');
    if (!notice) return;
    notice.textContent = text;
    notice.hidden = false;
}
function hideMakeNotice() {
    const notice = document.getElementById('make-notice');
    if (notice && !notice.hidden) { notice.hidden = true; notice.textContent = ''; }
}
// A press or a key is the person moving on: the press that brought a notice comes before it, so it is not taken away
// by its own press. One on a layer over the page is not: a notice told as a file was opened lies under the report of
// that, and its OK took it away unseen. It is read out as the layer goes, when a reader is back on the page.
const underALayer = () => document.documentElement.classList.contains(OPEN_CLASS);
for (const press of ['pointerdown', 'keydown']) document.addEventListener(press, () => { if (!underALayer()) hideMakeNotice(); }, true);
new MutationObserver(() => {
    const notice = document.getElementById('make-notice'), live = document.getElementById('resource-live');
    if (underALayer() || !notice || notice.hidden || !live) return;
    live.textContent = '';
    live.textContent = notice.textContent;
}).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

/**
 * The blank project a made board begins as: one blank A4 page on the Define view, on `grid`, with any song already added.
 * It begins once the maker's script has come, and a file can be opened before that: it was asked for later than the page
 * was, so the blank board takes the place of none. A file that is open is left as it is, and one still being read opens
 * over the blank board when it is ready.
 */
async function startMakeProject(grid: BoardGrid) {
    if (openedEarly) return;
    const mine = ++projectGeneration;
    forgetTilePictures();
    if (projectsBegun === 0) latestOpened = ++projectsBegun;
    appState.mode = 'karaoke';
    makeActive = true;
    switchView('loading-view');
    try {
        const paper = await blankPageImage(BOARD_GRID.width, BOARD_GRID.height);
        if (projectGeneration !== mine) return;
        appState.origin = emptyOrigin();
        resetIds();
        appState.pages = [{ image: paper, width: BOARD_GRID.width, height: BOARD_GRID.height, symbols: [], sequence: [] }];
        appState.currentPageIndex = 0;
        appState.interaction.selectedIndices.clear();
        appState.gridConfig = withGrid(appState.gridConfig, grid);
        await recordSources();
        await loadSongForSync();
        if (projectGeneration !== mine) return;
        beginHistory();
        switchView('define-symbols-view');
        updateMakeUI();
        setTimeout(() => { resizeCanvas(); drawCanvas(); }, 100);
    } catch (e) {
        console.error(e);
        makeActive = false;
        dom.errorBox.textContent = "Error: " + (e as Error).message;
        dom.errorBox.style.display = 'block';
        switchView('upload-view');
    }
}

/** The board as it is, each tile's picture as `said` gives it. */
const boardNow = (said: (picture: HTMLImageElement) => string) => appState.pages.map((p) => ({
    width: p.width, height: p.height,
    tiles: p.symbols.filter((t) => t.customImage).map((t) => ({ ...(t.id ? { id: t.id } : {}), x: t.x, y: t.y, width: t.width, height: t.height, picture: said(t.customImage as HTMLImageElement) })),
}));

/** The views a video is on show on: the Result view, and See Song's own on which its order and its cues are set, where a file can have been saved. */
const SHOWS_THE_VIDEO = ['order-view', 'sync-view', 'result-view'];

const makeDoor: MakeDoor = {
    start: (grid = FIRST_GRID) => startMakeProject(grid),
    pageTiles: pageBoxes,
    currentPage: () => appState.currentPageIndex,
    grid: boardGrid,
    chooseGrid: chooseBoardGrid,
    onGrid(listener) {
        gridShown = listener;
        listener(boardGrid(), projectGeneration);
    },
    onPutBack(listener) { boardPutBack = listener; },
    placeTile(pageIdx, box, picture) {
        const page = appState.pages[pageIdx];
        if (!page) return;
        saveHistoryState();
        page.symbols.push({ ...fitInside(box, pictureShape(picture)), customImage: picture });
        appState.currentPageIndex = pageIdx;
        appState.interaction.selectedIndices.clear();
        appState.interaction.selectedIndices.add(page.symbols.length - 1);
        updatePageLabels();
        updateToolbarUI();
        resizeCanvas(); drawCanvas();
        saveHistoryState();
    },
    async video() {
        if (!SHOWS_THE_VIDEO.includes(appState.currentView)) return undefined;
        const video = toDraft(modelOfApp(await collectSources()));
        return SHOWS_THE_VIDEO.includes(video.settings.view) ? video : undefined;   // the board may be on show by then
    },
    shownStyle() {
        return appState.currentView === 'result-view' ? appState.styleConfig.presentationMode : undefined;
    },
    async lay(pages) {
        const { width, height } = BOARD_GRID;
        // Every page it needs is made before any is changed, so a page on show is never half laid.
        const spare = await Promise.all(pages.slice(appState.pages.length).map(() => blankPageImage(width, height)));
        if (openedEarly) return;   // as startMakeProject: the page is the opened file's
        for (const image of spare) appState.pages.push({ image, width, height, symbols: [], sequence: [] });
        pages.forEach((tiles, i) => {
            appState.pages[i].symbols = tiles.map(({ box, picture }) => ({ ...fitInside(box, pictureShape(picture)), customImage: picture }));
            invalidatePageBoxes(i);
        });
        appState.currentPageIndex = 0;
        appState.interaction.selectedIndices.clear();
        beginHistory();
        updatePageLabels();
        updateToolbarUI();
        resizeCanvas(); drawCanvas();
    },
    repicture(map) {
        saveHistoryState();
        appState.pages.forEach((page, i) => {
            for (const sym of page.symbols) {
                const next = sym.customImage ? map.get((sym.customImage as HTMLImageElement).src) : undefined;
                if (next) sym.customImage = next;
            }
            invalidatePageBoxes(i);
        });
        resizeCanvas(); drawCanvas();
        saveHistoryState();
    },
    snapshot: () => boardNow(getBase64Image),
    tiles: () => boardNow((picture) => picture.src),
    cues: () => appState.symbols.map((cue) => ({ tile: cue.id ?? '', start: cue.startTime || 0, end: cue.endTime || 0 })),
    // A video made again begins its own history, so Undo does not put back what it cleared.
    marksCleared: (cleared) => showMarksNote(cleared, false),
    openDoor(again = false) {
        // Make my video begins a project of its own. A video made again is the open project's: it takes that project's
        // number, so it opens only while that project is still the one open, and a project chosen meanwhile is not
        // dropped for it.
        const door = setDoor(again ? latestOpened : ++projectsBegun, again);
        return {
            ...door,
            // While it is made the loading view shows; if it cannot be opened the board comes back as it was.
            busy(message) {
                if (message !== null) { dom.loadingMessage.textContent = message; switchView('loading-view'); }
                else if (appState.currentView === 'loading-view') { switchView('define-symbols-view'); setTimeout(() => { resizeCanvas(); drawCanvas(); }, 50); }
            },
        };
    },
    say: announceMake,
    tell: tellMake,
    holdExports: (work) => holdExportsUntil(work),
    onOpened(listener) {
        madeOpened = listener;
        // Told once the maker has finished setting itself up: it does that in one go. Until then the page is that project's,
        // and nothing the maker starts with is put on it (`lay`, `keepMusic`).
        if (openedEarly) queueMicrotask(() => {
            const early = openedEarly!;
            openedEarly = null;
            listener(early);
        });
    },
    ownHistory(history) {
        makerHistory = history;
        updateUndoRedoUI();
        return updateUndoRedoUI;
    },
    keepMusic(music) {
        if (openedEarly) return;
        // Replaces the board's music, leaving any other resource the project has; a board with none has no list.
        const { resources, ...rest } = appState.origin;
        const kept = [...(resources ?? []).filter((r) => r.id !== 'board'), ...(music ? [music] : [])];
        appState.origin = kept.length > 0 ? { ...rest, resources: kept } : rest;
    },
    partOpen(part) {
        partOnPage = part;
        // The browser's own ways out ask too (asksToStay), for as long as a part is open.
        window.removeEventListener('beforeunload', asksToStay);
        if (part !== null) window.addEventListener('beforeunload', asksToStay);
        showPlace(placeHere());
        // The part's name stands in the place of the page's own. (Help's guide is still the page's.) The bar may have room
        // for less than the whole of it, which is then under the pointer.
        for (const t of document.querySelectorAll<HTMLElement>('#make-title, #stave-title')) {
            if (part !== null) t.textContent = part.name;
            t.title = part?.name ?? '';
        }
        showMakeLayout();
    },
    ask(question, then) {
        showConfirm({
            title: escapeHtml(question.title), message: escapeHtml(question.message), confirmText: question.yes,
            cancelText: 'Stay here', danger: false, onConfirm: then,
        });
    },
    keysTaken: () => exportLocked() || dialogOpen(),
};

function openRequestedMake() {
    if (makeVariant === null) return;
    import('./src/workspace/make-board')
        .then(({ prepareMake }) => prepareMake(makeVariant, makeDoor))
        .catch((err) => ({ ok: false as const, message: (console.error(err), 'The board maker could not be opened. Reload the page to try again.') }))
        .then((result) => {
            if (result.ok === false) { dom.errorBox.textContent = result.message; dom.errorBox.style.display = 'block'; }
        });
}

function clearCurrentPageSymbols() {
    const page = appState.pages[appState.currentPageIndex];
    if (page) {
        saveHistoryState();
        // The steps and their recorded times go first: pruneGlobalSequence has to
        // see the tiles the steps still point at to keep the others' timings.
        pruneGlobalSequence(appState.currentPageIndex, { clearPage: true });
        page.symbols = [];
        page.sequence = [];
        invalidatePageBoxes(appState.currentPageIndex);
        appState.interaction.selectedIndices.clear();
        appState.interaction.isDragging = false;
        updateToolbarUI();
        showMakePages();   // the board has a grid once its last tile with no picture has gone
        drawCanvas();
        saveHistoryState();
    }
}
function deleteSelectedSymbols() {
    const page = appState.pages[appState.currentPageIndex];
    if (!page || appState.interaction.selectedIndices.size === 0) return;
    saveHistoryState();
    const indicesToDelete = Array.from(appState.interaction.selectedIndices).sort((a: number, b: number) => b - a);
    indicesToDelete.forEach(index => {
        // Keep both the legacy per-page order and the cross-page sequence valid.
        // The cross-page sequence goes first, while the tiles its steps point at
        // are still there: that is how the other steps keep their recorded times.
        pruneGlobalSequence(appState.currentPageIndex, { removedSym: index });
        page.symbols.splice(index, 1);
        page.sequence = page.sequence.filter(i => i !== index).map(i => i > index ? i - 1 : i);
    });
    invalidatePageBoxes(appState.currentPageIndex);
    appState.interaction.selectedIndices.clear();
    appState.interaction.isDragging = false;
    updateToolbarUI();
    showMakePages();   // as for Clear page
    drawCanvas();
    saveHistoryState();
}
function selectSimilarColors() {
    const page = appState.pages[appState.currentPageIndex];
    if (appState.interaction.selectedIndices.size === 0) {
        alert("Select a tile first to find matches.");
        return;
    }
    // Get color of first selected
    const firstIdx = appState.interaction.selectedIndices.values().next().value;
    const targetSym = page.symbols[firstIdx];
    
    // Optimized: Create canvas once for the whole page
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = page.width;
    tempCanvas.height = page.height;
    const ctx = tempCanvas.getContext('2d');
    if (!ctx) return;
    
    ctx.drawImage(page.image, 0, 0);
    const fullImageData = ctx.getImageData(0, 0, page.width, page.height).data;
    
    // Helper to get color from full image data
    const getColorFromData = (s: any) => {
        const cx = Math.floor(s.x + s.width / 2);
        const cy = Math.floor(s.y + s.height / 2);
        const index = (cy * page.width + cx) * 4;
        return [fullImageData[index], fullImageData[index+1], fullImageData[index+2]];
    };

    const targetColor = getColorFromData(targetSym);

    page.symbols.forEach((sym, idx) => {
        const c = getColorFromData(sym);
        // Simple distance
        const dist = Math.sqrt(Math.pow(c[0]-targetColor[0], 2) + Math.pow(c[1]-targetColor[1], 2) + Math.pow(c[2]-targetColor[2], 2));
        if (dist < 50) appState.interaction.selectedIndices.add(idx);
    });
    updateToolbarUI();
    drawCanvas();
}
/**
 * How many tiles Delete would take, said in the tool's name and not in sight: the tool stays a picture with its word
 * under it (KD110). Writing the count as the button's whole content took both away the first time anything was selected,
 * so the count has an element of its own inside the tool, made the first time there is something to say.
 */
function updateToolbarUI() {
    const count = appState.interaction.selectedIndices.size;
    const tool: HTMLElement = dom.define.btnDelete;
    let said = tool.querySelector<HTMLElement>('.rail-count');
    if (!said) {
        said = document.createElement('span');
        said.className = 'rail-count vh';
        tool.appendChild(said);
    }
    said.textContent = count > 0 ? ` ${count} selected` : '';
}
// Scale that makes the songboard fit the width it has to live in.
//
// A rendered PDF page is commonly 1600px+ wide. Sizing the canvas straight off
// page.width made the element that many CSS px across, which the container then
// grew to fit, so the whole document overflowed sideways — and a phone responds
// to a wide document by zooming out to fit it, shrinking the entire interface.
// That is the "malformed display size": the app was not laid out wrongly, it was
// being scaled down to accommodate one oversized canvas. The Order stage already
// fits to its container (see setupOrderView); this brings Define into line.
// Cached rather than recomputed on demand: drawCanvas and the pointer handlers
// must use exactly the scale the canvas was sized with, or the drawing and the
// hit-testing drift apart. Recomputing from clientWidth would also be circular,
// because the canvas is itself part of what determines that width.
let _defineFit = 1;
function defineFitScale(): number {
    return _defineFit;
}

// Total scale from page coordinates to canvas pixels: fit to the container, then
// apply the user's zoom on top. Zoom still enlarges — the container scrolls.
function defineScale(): number {
    return defineFitScale() * appState.interaction.zoomLevel;
}

function resizeCanvas() {
    const page = appState.pages[appState.currentPageIndex];
    if (!page) return;
    const canvas = dom.define.canvas;
    const container = dom.define.canvasContainer;
    if (container && page.width) {
        // Collapse the canvas AND its container before measuring, then read the
        // space the parent actually has. Measuring the container directly is no
        // good once it has already been propped open by an oversized canvas —
        // it reports the inflated width, we fit to that, and the document stays
        // too wide, which is what makes a phone zoom the whole interface out.
        const prevCanvas = canvas.style.width;
        const prevContainer = container.style.width;
        canvas.style.width = '0px';
        container.style.width = '0px';
        const parent = container.parentElement as HTMLElement | null;
        const avail = parent ? parent.clientWidth : container.clientWidth;
        container.style.width = prevContainer;
        canvas.style.width = prevCanvas;
        if (avail > 0) _defineFit = avail / page.width;
    }
    const s = defineScale();
    canvas.width = page.width * s;
    canvas.height = page.height * s;
    drawCanvas();
}
function drawCanvas() {
    const ctx = dom.define.ctx;
    const page = appState.pages[appState.currentPageIndex];
    if (!page || !ctx) return;
    ctx.save();
    const dScale = defineScale();
    ctx.scale(dScale, dScale);
    ctx.clearRect(0, 0, page.width, page.height);
    ctx.drawImage(page.image, 0, 0);
    if (makeActive) {
        // The grid the board is on as faint dashed guides, for the slots nothing is in yet.
        ctx.save();
        ctx.setLineDash([10 / dScale, 8 / dScale]);
        ctx.strokeStyle = '#b9b6d6';
        ctx.lineWidth = 3 / dScale;
        const boxes = page.symbols.map(boxOf);
        for (const cell of boardCells(boardGrid(), page)) {
            if (firstFreeCell([cell], boxes) === 0) ctx.strokeRect(cell.x, cell.y, cell.width, cell.height);
        }
        ctx.restore();
    }
    
    ctx.lineWidth = 4 / dScale;
    page.symbols.forEach((s: any, idx: number) => {
        // Render custom image if present
        if (s.customImage) {
            drawPictureFitted(ctx, s.customImage, s.x, s.y, s.width, s.height, true);
        }

        if (appState.interaction.selectedIndices.has(idx)) {
            ctx.strokeStyle = '#00ffff'; ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
        } else {
            ctx.strokeStyle = '#2b7de9'; ctx.fillStyle = 'rgba(43, 125, 233, 0.1)';
        }
        ctx.beginPath(); ctx.rect(s.x, s.y, s.width, s.height);
        ctx.fill(); ctx.stroke();

        // Draw Resize Handle for selected
        if (appState.interaction.selectedIndices.has(idx)) {
            const handleSize = 10 / dScale;
            ctx.fillStyle = '#1a73e8';
            ctx.fillRect(s.x + s.width - handleSize/2, s.y + s.height - handleSize/2, handleSize, handleSize);
        }
    });
    ctx.restore();
    // Marquee
    if (appState.interaction.dragAction === 'marquee' && appState.interaction.isDragging) {
         const {marqueeStart: s, marqueeCurrent: c} = appState.interaction;
         const x = Math.min(s.x, c.x) * dScale;
         const y = Math.min(s.y, c.y) * dScale;
         const w = Math.abs(c.x - s.x) * dScale;
         const h = Math.abs(c.y - s.y) * dScale;
         ctx.save(); ctx.strokeStyle = '#1a73e8'; ctx.setLineDash([5, 5]); ctx.strokeRect(x, y, w, h); ctx.restore();
    }
    positionKeepShapeToggle();
}
// The tile detector, as a pure function over pixels. Extracted from
// runGridDetection so the video import can run the SAME detection on a captured
// frame that a PDF page gets — one algorithm, one sensitivity slider, one set of
// behaviours to learn, instead of a separate crop-a-rectangle-by-eye flow.
function detectBoxes(data: Uint8ClampedArray, w: number, h: number, threshold: number): SymbolTile[] {
    const out: SymbolTile[] = [];
    let rows = [], inRow = false, startY = 0;
    for (let y = 0; y < h; y++) {
        let count = 0;
        for (let x=0; x<w; x+=2) {
            const idx = (y*w+x)*4;
            if (data[idx] < threshold || data[idx+1] < threshold || data[idx+2] < threshold) count++;
        }
        if (count > w*0.002) { if(!inRow) { inRow=true; startY=y; } }
        else { if(inRow) { inRow=false; if(y-startY > 20) rows.push({s:startY, e:y}); } }
    }
    if(inRow) rows.push({s:startY, e:h});

    rows.forEach(r => {
        let inCol = false, startX = 0;
        for (let x=0; x<w; x++) {
            let count=0;
            for (let y=r.s; y<r.e; y+=2) {
                const idx = (y*w+x)*4;
                if (data[idx] < threshold || data[idx+1] < threshold || data[idx+2] < threshold) count++;
            }
            if (count > (r.e-r.s)*0.002) { if(!inCol) { inCol=true; startX=x; } }
            else { if(inCol) { inCol=false; if(x-startX > 20) out.push({x:startX, y:r.s, width:x-startX, height:r.e-r.s}); } }
        }
        if(inCol && w-startX>20) out.push({x:startX, y:r.s, width:w-startX, height:r.e-r.s});
    });
    return out;
}

// Pixels of any image, ready for detectBoxes.
function imagePixels(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number): Uint8ClampedArray {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
}

/**
 * A tile found again in the place an earlier tile was is that tile: it keeps its
 * id. So detecting a page that nobody has edited changes nothing, not even the
 * ids an undo snapshot holds, and so takes no new undo step.
 */
function keepIdsOfTilesFoundAgain(found: SymbolTile[], earlier: SymbolTile[]) {
    const unclaimed = earlier.filter(t => t.id);
    for (const tile of found) {
        const i = unclaimed.findIndex(e => e.x === tile.x && e.y === tile.y && e.width === tile.width && e.height === tile.height);
        if (i === -1) continue;
        tile.id = unclaimed[i].id;
        unclaimed.splice(i, 1);
    }
}

function runGridDetection(pageIndex: number = appState.currentPageIndex, draw: boolean = true) {
    const page = appState.pages[pageIndex];
    if (!page) return;
    const earlier = page.symbols;
    // The steps made from the old tiles go first, with their recorded times (see
    // clearCurrentPageSymbols); then the tiles are cleared for detection.
    pruneGlobalSequence(pageIndex, { clearPage: true });
    page.symbols = []; // Clear previous
    page.sequence = [];
    invalidatePageBoxes(pageIndex);
    // The selection named the old tiles by number; those tiles are gone, so it goes too, or a number past the new
    // last tile makes the next press on the canvas throw (KD10).
    if (pageIndex === appState.currentPageIndex) appState.interaction.selectedIndices.clear();

    // Object detection first (handles coloured backgrounds, staggered rows,
    // touching tiles, and ignores titles/logos); the legacy row-band scan only
    // as a fallback, so a page it can't read is never worse off than before.
    const smart = detectTiles(page.image, page.width, page.height, {
        threshold: appState.gridConfig.contentThreshold,
        minWidth: 20,    // page px — matches the legacy scan's floor
        minHeight: 20,
    });
    if (smart.length >= 1) {
        page.symbols = smart;
    } else {
        // Nothing recognised. That is the RIGHT answer for an empty template
        // (a decorative frame, a blank card) — only fall back to the legacy
        // row-band scan when it finds a plausible board (3+ boxes), so it can
        // rescue an exotic layout without re-boxing empty page furniture.
        const data = imagePixels(page.image, page.width, page.height);
        const legacy = detectBoxes(data, page.width, page.height, appState.gridConfig.contentThreshold);
        page.symbols = legacy.length >= 3 ? legacy : [];
    }
    keepIdsOfTilesFoundAgain(page.symbols, earlier);
    if (draw && pageIndex === appState.currentPageIndex) drawCanvas();
}
function handleDefineCanvasDown(e: MouseEvent | TouchEvent) {
    if (e.type === 'touchstart') {
        if ((e as TouchEvent).touches.length === 2) {
            appState.interaction.lastTouchDistance = 0;
            return;
        }
    }

    const pos = getPointerPos(e, dom.define.canvas);
    const scale = defineScale();
    const x = pos.x / scale;
    const y = pos.y / scale;
    
    const page = appState.pages[appState.currentPageIndex];

    // Check for Resize Handle first
    let resizeIdx = -1;
    const handleSize = 30 / scale; // Generous hit area for mobile
    appState.interaction.selectedIndices.forEach(idx => {
        const s = page.symbols[idx];
        const hX = s.x + s.width - handleSize/2;
        const hY = s.y + s.height - handleSize/2;
        if (x >= hX && x <= hX + handleSize && y >= hY && y <= hY + handleSize) resizeIdx = idx;
    });

    if (resizeIdx !== -1) {
        if (e.cancelable) e.preventDefault();
        saveHistoryState();
        appState.interaction.dragAction = 'resize';
        appState.interaction.dragStart = {x, y};
        appState.interaction.isDragging = true;
        resizeOrigin = { x, y, boxes: new Map([...appState.interaction.selectedIndices].map((i) => [i, boxOf(page.symbols[i])] as [number, Box])) };
        return;
    }

    // Later tiles are drawn over earlier ones, so hit-test in reverse draw order.
    let hitIndex = page.symbols.length - 1;
    for (; hitIndex >= 0; hitIndex--) {
        const tile = page.symbols[hitIndex];
        if (x >= tile.x && x <= tile.x + tile.width && y >= tile.y && y <= tile.y + tile.height) break;
    }

    if (hitIndex !== -1) {
        if (e.type === 'touchstart' && e.cancelable) e.preventDefault();
        if (e.shiftKey) {
            if (appState.interaction.selectedIndices.has(hitIndex)) appState.interaction.selectedIndices.delete(hitIndex);
            else appState.interaction.selectedIndices.add(hitIndex);
        } else {
            if (!appState.interaction.selectedIndices.has(hitIndex)) {
                appState.interaction.selectedIndices.clear();
                appState.interaction.selectedIndices.add(hitIndex);
            }
        }
        saveHistoryState();
        appState.interaction.dragAction = 'move';
        appState.interaction.dragStart = {x, y};
    } else {
        if (e.type === 'touchstart') {
            appState.interaction.dragAction = 'none';
        } else {
            if (!e.shiftKey) appState.interaction.selectedIndices.clear();
            appState.interaction.dragAction = 'marquee';
            appState.interaction.marqueeStart = {x, y};
            appState.interaction.marqueeCurrent = {x, y};
            appState.interaction.initialSelection = new Set(appState.interaction.selectedIndices);
        }
    }
    appState.interaction.isDragging = true;
    drawCanvas(); updateToolbarUI();
}
function handleDefineCanvasMove(e: MouseEvent | TouchEvent) {
    if (e.type === 'touchmove') {
        if ((e as TouchEvent).touches.length === 2) {
             if (e.cancelable) e.preventDefault();
             handlePinchZoom(e as TouchEvent);
             return;
        }
        if (appState.interaction.dragAction !== 'none' && e.cancelable) {
             e.preventDefault();
        }
    }
    if (!appState.interaction.isDragging || appState.interaction.dragAction === 'none') return;
    
    const pos = getPointerPos(e, dom.define.canvas);
    const scale = defineScale();
    const x = pos.x / scale;
    const y = pos.y / scale;
    const page = appState.pages[appState.currentPageIndex];

    if (appState.interaction.dragAction === 'move') {
        const dx = x - appState.interaction.dragStart.x;
        const dy = y - appState.interaction.dragStart.y;
        appState.interaction.selectedIndices.forEach(idx => {
            page.symbols[idx].x += dx; page.symbols[idx].y += dy;
        });
        appState.interaction.dragStart = {x, y};
    } else if (appState.interaction.dragAction === 'resize') {
        const dx = x - appState.interaction.dragStart.x;
        const dy = y - appState.interaction.dragStart.y;
        appState.interaction.selectedIndices.forEach(idx => {
            const s = page.symbols[idx];
            const origin = resizeOrigin?.boxes.get(idx);
            if (keepsShape(s) && origin && resizeOrigin) {
                // Keeps the picture's shape: measured from where the drag began, so the corner follows the pointer along
                // the axis that moved further instead of drifting away from it.
                const box = resizeKeepingRatio(origin, x - resizeOrigin.x, y - resizeOrigin.y, pictureShape(s.customImage as HTMLImageElement), 10);
                s.width = box.width; s.height = box.height;
            } else {
                s.width = Math.max(10, s.width + dx);
                s.height = Math.max(10, s.height + dy);
            }
        });
        appState.interaction.dragStart = {x, y};
    } else if (appState.interaction.dragAction === 'marquee') {
        appState.interaction.marqueeCurrent = {x, y};
        const s = appState.interaction.marqueeStart;
        const mx = Math.min(s.x, x), my = Math.min(s.y, y), mw = Math.abs(x-s.x), mh = Math.abs(y-s.y);
        appState.interaction.selectedIndices = new Set(appState.interaction.initialSelection);
        page.symbols.forEach((sym: any, i: number) => {
            if (mx < sym.x + sym.width && mx + mw > sym.x && my < sym.y + sym.height && my + mh > sym.y) {
                appState.interaction.selectedIndices.add(i);
            }
        });
        updateToolbarUI();
    }
    drawCanvas();
}
/**
 * A drag on the board stops where it is, with no step of its own: for what is about to put other tiles in the selection
 * while the pointer is still down (pictures that have just been read). The drag would carry on with them otherwise: a
 * tile being moved would stop and the new ones follow the pointer.
 */
function endTileDrag(): void {
    resizeOrigin = null;
    appState.interaction.isDragging = false;
    appState.interaction.dragAction = 'none';
}
function handleDefineCanvasUp() {
    // A move or a resize is one undo step, taken when it ends (a press that moved nothing adds none).
    const moved = appState.interaction.dragAction === 'move' || appState.interaction.dragAction === 'resize';
    resizeOrigin = null;
    appState.interaction.isDragging = false;
    appState.interaction.dragAction = 'none';
    drawCanvas();
    if (moved) saveHistoryState();
}

// --- Ids ---
// Every source tile and every step of the reading order has an id that outlives
// edits, saves and loads, so anything recorded about a step stays with that step.
// Ids are handed out here, on first need, in page-then-tile order and in reading
// order, so the same project built the same way always gets the same ids. An id
// that is malformed or already taken is replaced. Counters only ever increase.

/** A new project starts counting again. */
function resetIds() {
    appState.ids = { tile: 1, occurrence: 1 };
}

function ensureIds() {
    const taken = new Set<string>();
    for (const page of appState.pages) {
        for (const tile of page.symbols) {
            if (!tile.id || idNumber('tile', tile.id) === null || taken.has(tile.id)) {
                tile.id = makeId('tile', appState.ids.tile++);
            }
            taken.add(tile.id);
        }
    }
    taken.clear();
    for (const step of appState.globalSequence) {
        if (!step.id || idNumber('occurrence', step.id) === null || taken.has(step.id)) {
            step.id = makeId('occurrence', appState.ids.occurrence++);
        }
        taken.add(step.id);
    }
}

// --- Order View Logic ---
// --- Cross-page sequence helpers ---
// The reading order is one continuous list of {page, sym} steps. This lets a
// song jump between pages and come back (verse p1 -> chorus p2 -> verse p1),
// and lets the same tile repeat anywhere. Legacy per-page page.sequence is
// migrated in on demand so old projects / in-memory state keep working.
function ensureGlobalSequence() {
    if (appState.globalSequence.length > 0) return;
    const anyLegacy = appState.pages.some(p => p.sequence && p.sequence.length > 0);
    if (!anyLegacy) return;
    const seq: SequenceStep[] = [];
    appState.pages.forEach((p, pi) => {
        (p.sequence || []).forEach(si => {
            if (p.symbols[si]) seq.push({ page: pi, sym: si });
        });
    });
    appState.globalSequence = seq;
    ensureIds();
}

// Global positions (1-based) at which a given tile on a page appears.
function globalPositionsFor(pageIdx: number, symIdx: number): number[] {
    const out: number[] = [];
    appState.globalSequence.forEach((step, i) => {
        if (step.page === pageIdx && step.sym === symIdx) out.push(i + 1);
    });
    return out;
}

// Remove every step that references a page, and (optionally) shift symbol
// indices after a deleted symbol on that page. Used by delete/clear/redetect.
function pruneGlobalSequence(pageIdx: number, opts: { removedSym?: number; clearPage?: boolean } = {}) {
    const mirror = flatMirrorsSequence();
    const before = appState.globalSequence.length;
    const keptIdx: number[] = [];
    appState.globalSequence = appState.globalSequence.filter((step, i) => {
        const keep = step.page !== pageIdx
            || (!opts.clearPage && !(opts.removedSym !== undefined && step.sym === opts.removedSym));
        if (keep) keptIdx.push(i);
        return keep;
    }).map(step => {
        if (step.page === pageIdx && opts.removedSym !== undefined && step.sym > opts.removedSym) {
            // The occurrence keeps its id and its scaffold assignment across the reindex.
            return { ...step, sym: step.sym - 1 };
        }
        return step;
    });
    // Timings already recorded ride along: drop the same rows from the flat
    // list so the surviving tiles keep their recorded times.
    if (mirror) {
        appState.symbols = keptIdx.map(i => appState.symbols[i]);
        appState.symbols.forEach((s, i) => s.globalIndex = i);
    }
    // The round loop and the canon's marks follow their steps to their new places, and a mark on a step that is
    // removed is cleared (KD15: Auto, which removes the page's steps before it adds them again; KD16: Clear; KD71).
    // Undo brings them back with the steps.
    if (keptIdx.length < before) {
        const place = placesAfterRemoval(keptIdx);
        followSongMarks(place, mirror ? { place, length: before } : null);
    }
}

// ---- The round loop and the canon's marks follow their tiles (KD71, KD74) ----------------------------------------
// Both name tiles by their place in the song. The round loop is a place in the drawn order (in the song's list of
// tiles while no order is drawn). The canon's marks are places in the song's list of tiles, which an edit of the order
// changes only while the list mirrors the order (flatMirrorsSequence); otherwise Finish builds it again, and takes the
// marks with it. An edit takes each mark to its tile's new place, or clears it when its tile has gone or the edit
// leaves it in an order it cannot have (src/project/marks.ts), and the note under the app bar says what was cleared.
// Undo puts back what was cleared.

/** Take the marks through an edit: `order` moves the round loop (null: it stays), `flat` the canon's marks (null: they stay). */
function followSongMarks(order: PlaceMap | null, flat: { place: PlaceMap; length: number; moved?: number } | null) {
    const cleared: ClearedMark[] = [];
    if (order) {
        const r = followRound(appState.round, order);
        appState.round = r.round;
        cleared.push(...r.cleared);
    }
    if (flat) {
        const c = appState.styleConfig;
        const after = followCanon({
            entries: c.canonEntries ?? [], starts: c.canonStarts ?? [], ends: c.canonEnds ?? [],
            loopStart: c.canonLoopStart ?? -1, loopEnd: c.canonLoopEnd ?? -1,
        }, flat.place, flat.length, flat.moved);
        c.canonEntries = after.marks.entries;
        c.canonStarts = after.marks.starts;
        c.canonEnds = after.marks.ends;
        c.canonLoopStart = after.marks.loopStart;
        c.canonLoopEnd = after.marks.loopEnd;
        cleared.push(...after.cleared);
    }
    noteClearedMarks(cleared);
}

/** What one edit cleared, gathered until it is done (a Delete in the Define view removes its tiles one at a time). */
let marksClearedPending: ClearedMark[] | null = null;
function noteClearedMarks(cleared: readonly ClearedMark[]) {
    if (!cleared.length) return;
    if (!marksClearedPending) {
        marksClearedPending = [];
        queueMicrotask(() => {
            const all = marksClearedPending ?? [];
            marksClearedPending = null;
            showMarksNote(all);
        });
    }
    marksClearedPending.push(...cleared);
}

/**
 * Say what an edit cleared, under the app bar, until it is closed, undone or another project opens. The words go in a
 * status region that is always on the page (only out of sight while there is nothing to say), so a screen reader hears
 * them when they change.
 */
function showMarksNote(cleared: readonly ClearedMark[], undo = true) {
    const c = appState.styleConfig;
    const text = clearedMarksNote(cleared, {
        canonOn: !!c.canonEnabled, voices: Math.max(2, Math.min(4, c.canonVoices || 2)), phrasesOn: !!c.canonPhrasesEnabled, undo,
    });
    const box = document.getElementById('marks-note');
    const said = document.getElementById('marks-note-text');
    const close = document.getElementById('btn-marks-note-close');
    if (!text || !box || !said) return;
    box.classList.remove('vh');
    if (close) close.hidden = false;
    said.textContent = text;
}

function hideMarksNote() {
    marksClearedPending = null;   // what an edit has just cleared goes unsaid too: it is undone, or of a project gone
    document.getElementById('marks-note')?.classList.add('vh');
    const close = document.getElementById('btn-marks-note-close');
    if (close) close.hidden = true;
    const said = document.getElementById('marks-note-text');
    if (said) said.textContent = '';
}

function setupOrderView() {
    const page = appState.pages[appState.currentPageIndex];
    if (!page) return;

    ensureGlobalSequence();

    if (dom.order.audio) {
        dom.order.audio.parentElement!.style.display = (appState.files.audioVocal || appState.files.audioBacking) ? 'block' : 'none';
    }

    // Fit to width mostly
    const containerW = dom.order.canvasContainer.clientWidth;
    const scale = containerW / page.width;
    dom.order.canvas.width = page.width * scale;
    dom.order.canvas.height = page.height * scale;
    dom.order.labelPage.textContent = `Page ${appState.currentPageIndex + 1} / ${appState.pages.length}`;
    drawOrderCanvas();
    renderOrderSequenceStrip();
    updateOrderLoopUI();
    updateOrderInsertUI();
}
function drawOrderCanvas() {
    const ctx = dom.order.ctx;
    const page = appState.pages[appState.currentPageIndex];
    const canvas = dom.order.canvas;
    const scale = canvas.width / page.width;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(page.image, 0, 0, canvas.width, canvas.height);

    const pageIdx = appState.currentPageIndex;
    const seq = appState.globalSequence;
    const center = (si: number) => {
        const s = page.symbols[si];
        return { cx: (s.x + s.width / 2) * scale, cy: (s.y + s.height / 2) * scale };
    };

    // Draw the reading path THROUGH this page. We connect consecutive global
    // steps that both land on this page; where the path arrives from or departs
    // to another page, we mark it so cross-page flow is visible.
    ctx.lineWidth = 3;
    for (let i = 0; i < seq.length; i++) {
        if (seq[i].page !== pageIdx) continue;
        const here = center(seq[i].sym);

        // Connector from the previous step, if it was also on this page.
        if (i > 0 && seq[i - 1].page === pageIdx) {
            const prev = center(seq[i - 1].sym);
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(79, 70, 229, 0.65)';
            ctx.moveTo(prev.cx, prev.cy);
            ctx.lineTo(here.cx, here.cy);
            ctx.stroke();
        } else if (i > 0) {
            // Arrived from another page — draw a small inbound chevron.
            drawPageJumpMarker(ctx, here.cx, here.cy, `from P${seq[i - 1].page + 1}`, true);
        }
        // Departs to another page after this step.
        if (i < seq.length - 1 && seq[i + 1].page !== pageIdx) {
            drawPageJumpMarker(ctx, here.cx, here.cy, `to P${seq[i + 1].page + 1}`, false);
        }
    }

    page.symbols.forEach((sym, idx) => {
        const x = sym.x * scale, y = sym.y * scale, w = sym.width * scale, h = sym.height * scale;
        if (sym.customImage) drawPictureFitted(ctx, sym.customImage, x, y, w, h, true);

        const positions = globalPositionsFor(pageIdx, idx);

        if (positions.length > 0) {
            ctx.fillStyle = 'rgba(79, 70, 229, 0.22)';
            ctx.strokeStyle = '#4f46e5';
            ctx.lineWidth = 3;
        } else {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.strokeStyle = '#999';
            ctx.lineWidth = 1;
        }
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);

        if (positions.length > 0) {
            // Badge shows every global position this tile occupies (repeats).
            const label = positions.join(',');
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const padW = Math.max(24, ctx.measureText(label).width + 12);
            const bx = x + w - padW / 2 - 3, by = y + 15;
            ctx.fillStyle = '#4f46e5';
            roundRect(ctx, bx - padW / 2, by - 11, padW, 22, 11);
            ctx.fill();
            ctx.fillStyle = 'white';
            ctx.fillText(label, bx, by + 1);
            ctx.textBaseline = 'alphabetic';
        }
    });

    // Highlight the round-loop start/end tiles on this page (matched by their
    // exact sequence position, so repeats are unambiguous).
    const r = appState.round;
    [{ i: r.start, txt: '⟲ LOOP START' }, { i: r.end, txt: 'LOOP END' }].forEach(({ i, txt }) => {
        if (i < 0 || !seq[i] || seq[i].page !== pageIdx) return;
        const sym = page.symbols[seq[i].sym];
        if (!sym) return;
        const x = sym.x * scale, y = sym.y * scale, w = sym.width * scale, h = sym.height * scale;
        ctx.save();
        ctx.fillStyle = 'rgba(129, 140, 248, 0.28)';
        ctx.fillRect(x, y, w, h);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#6366f1';
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        const lw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = '#6366f1';
        roundRect(ctx, x + w / 2 - lw / 2, y + h - 20, lw, 17, 8);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(txt, x + w / 2, y + h - 8);
        ctx.restore();
    });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function drawPageJumpMarker(ctx: CanvasRenderingContext2D, cx: number, cy: number, label: string, inbound: boolean) {
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 12;
    const y = inbound ? cy - 22 : cy + 22;
    ctx.fillStyle = inbound ? '#0891b2' : '#d97706';
    roundRect(ctx, cx - w / 2, y - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.fillText(label, cx, y + 1);
    ctx.restore();
}

// The Order strip's thumbnails, found by what they show (the picture, the part of it and the size), so re-rendering
// the strip is cheap even with a long, repeat-heavy sequence, and a tile given another picture, moved or resized gets
// a fresh one (KD14: they were found by page and tile number). The oldest go first past THUMB_CACHE_MAX.
const _thumbCache = new Map<string, string>();
const THUMB_CACHE_MAX = 600;
function stepThumb(pageIdx: number, symIdx: number): string {
    const page = appState.pages[pageIdx];
    const sym = page?.symbols[symIdx];
    if (!sym) return '';
    const key = sym.customImage
        ? derivativeKey(pictureNames.nameOf(sym.customImage), null, 80, 80)
        : derivativeKey(pictureNames.nameOf(page.image), { x: sym.x, y: sym.y, width: sym.width, height: sym.height }, 80, 80);
    const cached = _thumbCache.get(key);
    if (cached) return cached;
    const off = document.createElement('canvas');
    off.width = 80; off.height = 80;
    const c = off.getContext('2d');
    if (c) {
        if (sym.customImage) drawPictureFitted(c, sym.customImage, 0, 0, 80, 80);
        else c.drawImage(page.image, sym.x, sym.y, sym.width, sym.height, 0, 0, 80, 80);
    }
    const url = off.toDataURL();
    _thumbCache.set(key, url);
    if (_thumbCache.size > THUMB_CACHE_MAX) _thumbCache.delete(_thumbCache.keys().next().value!);
    return url;
}
// Tiles on a page changed (deleted, cleared, redetected): the sheet's crop box for the page is worked out again. The
// thumbnails need nothing: a changed tile has a new key.
function invalidatePageBoxes(pageIdx: number) {
    _bboxCache.delete(pageIdx);
}

function moveSequenceStep(from: number, to: number) {
    const seq = appState.globalSequence;
    if (to < 0 || to >= seq.length || from === to) return;
    scaffoldLastTile = -1;   // flat indices shift; the remembered tap is void
    const mirror = flatMirrorsSequence();
    const [step] = seq.splice(from, 1);
    seq.splice(to, 0, step);
    if (mirror) {
        // Timings already recorded: move the tile through the flat list too,
        // but keep each recorded time pinned to its slot in the song — the
        // symbols shuffle, the timeline stays monotonic.
        const times = appState.symbols.map(s => ({ st: s.startTime, et: s.endTime }));
        const [flat] = appState.symbols.splice(from, 1);
        appState.symbols.splice(to, 0, flat);
        appState.symbols.forEach((s, i) => {
            s.globalIndex = i;
            s.startTime = times[i].st;
            s.endTime = times[i].et;
        });
    }
    // The round loop and the canon's marks go with their tiles; one the move leaves out of order is cleared (KD71).
    const place = placesAfterMove(from, to);
    followSongMarks(place, mirror ? { place, length: appState.symbols.length, moved: from } : null);
    saveHistoryState();
    drawOrderCanvas();
    renderOrderSequenceStrip();
    updateOrderLoopUI();
}

// True when the flat Sync/Result tile list still lines up 1:1 with the reading
// order — flat[i] was built from sequence[i] and both point at the same source
// tile. This is what makes it safe to edit the order after timings have been
// recorded: aligned edits mirror themselves into the flat list and the
// timings survive, instead of the list being rebuilt from scratch (which
// wipes every recorded time).
function flatMatchesSequence(seq: SequenceStep[] = appState.globalSequence): boolean {
    if (seq.length === 0 || appState.symbols.length !== seq.length) return false;
    return seq.every((step, i) => {
        const src = appState.pages[step.page]?.symbols[step.sym];
        const flat = appState.symbols[i];
        return !!src && !!flat && flat.pageIndex === step.page &&
            flat.x === src.x && flat.y === src.y &&
            flat.width === src.width && flat.height === src.height;
    });
}

// True when the flat list still corresponds to the drawn order step for step: entry i was
// made from step i (it carries the step's id), whatever has happened to the tiles since.
// A tile moved a few pixels, resized or given another picture makes flatMatchesSequence
// false, and Finish rebuilds the list for that (its pictures are out of date); it does not
// make the entries any less the steps' own.
function flatFollowsSequence(seq: SequenceStep[] = appState.globalSequence): boolean {
    return seq.length > 0 && appState.symbols.length === seq.length
        && seq.every((step, i) => !!step.id && appState.symbols[i].occurrenceId === step.id);
}

// Whether an edit of the order or of the tiles is mirrored into the flat list, so every
// recorded time stays with its own step (and, when a step is moved, with its slot of the
// song): while the list matches the page, or at least still has an entry for each step.
function flatMirrorsSequence(): boolean {
    return flatMatchesSequence() || flatFollowsSequence();
}

// Whether Finish has anything to rebuild: the flat list already is the song Finish would
// build from the reading order, tile for tile. With no order drawn that song is every tile
// on every page in page order (effectiveSequence), so a list built from it is as current
// as one built from a drawn order (KD13). A tile given another picture since does not make
// it out of date, with or without a drawn order: the Sync view takes each tile's picture
// into the list as it opens (refreshFlatPictures, since slice B1), so Finish keeps the
// recorded timings and the new picture reaches the video all the same. Edits use
// flatMatchesSequence, which is about the drawn order alone: adding a first step to an
// empty order does change the song.
function flatIsCurrent(): boolean {
    if (appState.globalSequence.length > 0) return flatMatchesSequence();
    return flatMatchesSequence(effectiveSequence());
}

// Insert steps into the reading order at slot `at` (0-based), downshifting
// every step after them — the fix for "I missed a tile and the song has 100
// of them". If timings are already recorded, matching entries are spliced
// into the flat tile list at the same slots so nothing else loses its time;
// the newcomers get a placeholder timing carved from their neighbours'
// window (see stampInsertedTimings). `at` past the end simply appends.
function insertSequenceSteps(at: number, steps: SequenceStep[], opts: { stamp?: boolean } = {}) {
    if (steps.length === 0) return;
    scaffoldLastTile = -1;   // flat indices shift; the remembered tap is void
    const seq = appState.globalSequence;
    const slot = Math.max(0, Math.min(at, seq.length));
    const mirror = flatMirrorsSequence();
    const flatLength = appState.symbols.length;
    let added = 0;
    seq.splice(slot, 0, ...steps);
    ensureIds();   // the new steps are occurrences from here on; their flat entries carry the id
    if (mirror) {
        const entries = steps.map((st) => buildFlatSymbolFor(st)).filter((e): e is SymbolTile => !!e);
        // A brand-new occurrence starts untimed even if its source tile
        // carries a time from another occurrence (e.g. a loaded project).
        entries.forEach(e => { e.startTime = 0; e.endTime = 0; });
        appState.symbols.splice(slot, 0, ...entries);
        appState.symbols.forEach((s, i) => s.globalIndex = i);
        if (opts.stamp !== false) stampInsertedTimings(slot, entries.length);
        added = entries.length;
    }
    // The round loop and the canon's marks stay on their tiles (KD71).
    followSongMarks(placesAfterInsert(slot, steps.length), mirror ? { place: placesAfterInsert(slot, added), length: flatLength } : null);
    // Tell the strip which steps just arrived so it rolls to them and flashes
    // them, wherever in the order they landed.
    _orderStripReveal = { at: slot, count: steps.length };
    saveHistoryState();
    drawOrderCanvas();
    renderOrderSequenceStrip();
    updateOrderLoopUI();
}

// Give freshly inserted flat entries a workable placeholder timing carved out
// of the surrounding tiles' windows, so they appear on the timeline where the
// missed word roughly is (a small nudge to fix) instead of sitting untimed at
// 0:00 where the fine-tune tools can't reach them. Runs only when the
// relevant neighbours are timed — during ordinary (pre-sync) ordering
// everything is untimed and this is a no-op.
function stampInsertedTimings(at: number, count: number) {
    if (count <= 0) return;
    const syms = appState.symbols;
    const prev = at > 0 ? syms[at - 1] : null;
    const next = at + count < syms.length ? syms[at + count] : null;
    const prevTimed = !!prev && ((prev.startTime || 0) > 0 || (prev.endTime || 0) > 0);
    const nextTimed = !!next && (next.startTime || 0) > 0;
    let winStart: number;
    let winEnd: number;
    if (prev && next && prevTimed && nextTimed) {
        const s = prev.startTime || 0;
        const e = next.startTime || 0;
        const pe = prev.endTime || 0;
        if (e - s < 0.02) return;
        if (pe > s && e - pe > 0.1) {
            // A real silence gap already sits after the previous tile — the
            // missed word almost certainly lives there. Fill it.
            winStart = pe;
            winEnd = e;
        } else {
            // Windows are contiguous: split the span between the two
            // neighbours' starts evenly with the newcomers; the previous
            // tile keeps the first share.
            winStart = s + (e - s) / (count + 1);
            winEnd = e;
            prev.endTime = winStart;
        }
    } else if (!prev && next && nextTimed) {
        // Inserted at the very front: take up to 0.8s per tile of the intro.
        winEnd = next.startTime || 0;
        winStart = Math.max(0, winEnd - 0.8 * count);
        if (winEnd - winStart < 0.02) return;
    } else if (prev && prevTimed && !next) {
        // Appended after the last timed tile: continue past its end.
        const pe = prev.endTime || 0;
        winStart = pe > (prev.startTime || 0) ? pe : (prev.startTime || 0) + 0.4;
        winEnd = winStart + 0.8 * count;
    } else {
        return; // an untimed neighbour → leave untimed; Sync flags it with ⚠️
    }
    const slice = (winEnd - winStart) / count;
    for (let i = 0; i < count; i++) {
        syms[at + i].startTime = winStart + i * slice;
        syms[at + i].endTime = winStart + (i + 1) * slice;
    }
}

// Arm/disarm insert mode at a strip slot ("insert before this tile"). Tapping
// the same ＋ again turns it off; arming replaces loop-marking mode.
function toggleInsertAt(seqIdx: number) {
    orderInsertAt = orderInsertAt === seqIdx ? -1 : seqIdx;
    if (orderInsertAt !== -1 && orderLoopMode) {
        orderLoopMode = false;
        updateOrderLoopUI();
    }
    renderOrderSequenceStrip();
    updateOrderInsertUI();
}

function updateOrderInsertUI() {
    const hint = dom.order.insertHint;
    if (!hint) return;
    if (orderInsertAt === -1) { hint.style.display = 'none'; return; }
    hint.style.display = 'block';
    const slot = Math.min(orderInsertAt, appState.globalSequence.length) + 1;
    hint.innerHTML = `➕ <strong>Insert mode:</strong> tap tiles on the page above — the next one becomes number <strong>${slot}</strong> and every tile after shifts down. Switch pages if the missing tile is elsewhere. Tap the green <strong>＋</strong> again when you're done.`;
}

// Renders the ENTIRE cross-page reading order (not just the current page), so
// the flow between pages is visible and editable in one place. Each item is
// tagged with its page, can be nudged left/right or removed, dragged to
// reorder, and clicking it jumps the canvas to that page.
function renderOrderSequenceStrip() {
    const strip = dom.order.sequenceStrip;
    if (!strip) return;
    // Rolling view: rebuilding wipes the browser's scroll position. Remember it,
    // and take (and clear) any pending reveal so the strip can roll to steps
    // that were just added instead of snapping back to the start.
    const prevScroll = strip.scrollLeft;
    const reveal = _orderStripReveal;
    _orderStripReveal = null;
    strip.innerHTML = '';

    if (appState.globalSequence.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'seq-empty';
        empty.textContent = 'Tap tiles on the page above in reading order. Switch pages any time — the order flows across pages and you can revisit a page to repeat tiles.';
        strip.appendChild(empty);
        return;
    }

    appState.globalSequence.forEach((step, seqIdx) => {
        const item = document.createElement('div');
        item.className = 'order-sequence-item';
        item.draggable = true;
        const onCurrentPage = step.page === appState.currentPageIndex;
        if (onCurrentPage) item.classList.add('active');

        // Round-loop shading/badges.
        const r = appState.round;
        if (r.start !== -1) {
            if (seqIdx === r.start) item.classList.add('loop-start');
            else if (seqIdx === r.end) item.classList.add('loop-end');
            else if (r.end !== -1 && seqIdx > r.start && seqIdx < r.end) item.classList.add('loop-mid');
            if (seqIdx === r.start || seqIdx === r.end) {
                const lb = document.createElement('div');
                lb.className = 'loop-badge';
                lb.textContent = seqIdx === r.start ? '⟲ start' : 'end';
                item.appendChild(lb);
            }
        }

        // Insert-mode caret: the next tapped tile lands BEFORE this one.
        if (seqIdx === orderInsertAt) {
            item.classList.add('insert-caret');
            const ib = document.createElement('div');
            ib.className = 'insert-badge';
            ib.textContent = '➕ here';
            item.appendChild(ib);
        }

        const img = document.createElement('img');
        img.src = stepThumb(step.page, step.sym);
        item.appendChild(img);

        const badge = document.createElement('div');
        badge.className = 'number-badge';
        badge.textContent = (seqIdx + 1).toString();
        item.appendChild(badge);

        // Page tag — only meaningful with multiple pages.
        if (appState.pages.length > 1) {
            const tag = document.createElement('div');
            tag.className = 'page-tag';
            tag.textContent = `P${step.page + 1}`;
            item.appendChild(tag);
        }

        const controls = document.createElement('div');
        controls.className = 'seq-controls';
        const mkBtn = (txt: string, title: string, fn: () => void) => {
            const b = document.createElement('button');
            b.className = 'seq-btn';
            b.textContent = txt;
            b.title = title;
            b.onclick = (e) => { e.stopPropagation(); fn(); };
            return b;
        };
        const btnInsert = mkBtn('＋', orderInsertAt === seqIdx
            ? 'Stop inserting'
            : `Insert missed tile(s) here: the next tile you tap on the page becomes number ${seqIdx + 1} and everything after shifts down`,
            () => toggleInsertAt(seqIdx));
        if (orderInsertAt === seqIdx) btnInsert.classList.add('insert-active');
        controls.appendChild(btnInsert);
        controls.appendChild(mkBtn('‹', 'Move earlier', () => moveSequenceStep(seqIdx, seqIdx - 1)));
        controls.appendChild(mkBtn('×', 'Remove from order', () => {
            const mirror = flatMirrorsSequence();
            const before = appState.globalSequence.length;
            appState.globalSequence.splice(seqIdx, 1);
            if (mirror) {
                // Timings already recorded: drop the same row from the flat
                // list so every other tile keeps its time. (Any silence left
                // behind shows up as a gap warning at the Sync stage.)
                appState.symbols.splice(seqIdx, 1);
                appState.symbols.forEach((s, i) => s.globalIndex = i);
            }
            // The round loop and the canon's marks stay on their tiles, and a mark on this one is cleared (KD71).
            const place = placesAfterRemoval([...Array(before).keys()].filter((i) => i !== seqIdx));
            followSongMarks(place, mirror ? { place, length: before } : null);
            if (orderInsertAt > seqIdx) orderInsertAt--;
            saveHistoryState();
            drawOrderCanvas();
            renderOrderSequenceStrip();
            updateOrderLoopUI();
            updateOrderInsertUI();
        }));
        controls.appendChild(mkBtn('›', 'Move later', () => moveSequenceStep(seqIdx, seqIdx + 1)));
        item.appendChild(controls);

        // Click the tile: in loop-marking mode it picks the loop bound;
        // otherwise it jumps the canvas to that tile's page.
        item.onclick = () => {
            if (orderLoopMode) { pickLoopStep(seqIdx); return; }
            if (step.page !== appState.currentPageIndex) {
                appState.currentPageIndex = step.page;
                setupOrderView();
            }
        };

        // Drag-to-reorder (desktop pointer).
        item.addEventListener('dragstart', (e) => {
            e.dataTransfer?.setData('text/plain', String(seqIdx));
            item.classList.add('dragging');
        });
        item.addEventListener('dragend', () => item.classList.remove('dragging'));
        item.addEventListener('dragover', (e) => e.preventDefault());
        item.addEventListener('drop', (e) => {
            e.preventDefault();
            const from = parseInt(e.dataTransfer?.getData('text/plain') || '', 10);
            if (!Number.isNaN(from)) moveSequenceStep(from, seqIdx);
        });

        strip.appendChild(item);
    });

    // Keep the view rolling with the work. Steps that were just added scroll
    // into view and pulse — targeted by INDEX, not "the last tile", so this is
    // right for an append, for a tile spliced in via insert mode, and for a
    // whole page added at once by Auto. Any other rebuild (reorder, removal,
    // page switch, loop marking) restores the position the user was at,
    // instantly so the strip's smooth scrolling doesn't swoosh from the start.
    const items = strip.children as HTMLCollectionOf<HTMLElement>;
    if (reveal && items.length) {
        const first = items[Math.max(0, Math.min(items.length - 1, reveal.at))];
        for (let i = reveal.at; i < reveal.at + reveal.count && i < items.length; i++) {
            items[i].classList.add('just-added');
        }
        // Centre the insertion point rather than scrollIntoView, which would
        // also scroll the page itself.
        const target = first.offsetLeft - (strip.clientWidth - first.offsetWidth) / 2;
        strip.scrollLeft = Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, target));
    } else {
        strip.style.scrollBehavior = 'auto';
        strip.scrollLeft = prevScroll;
        strip.style.scrollBehavior = '';
    }
}

/**
 * Steps added by the last insertSequenceSteps() call, for the strip to roll to
 * and flash on its next render. Cleared as soon as that render consumes it, so
 * only a genuine addition moves the view.
 */
let _orderStripReveal: { at: number; count: number } | null = null;

function handleOrderCanvasClick(e: MouseEvent | TouchEvent) {
    const pos = getPointerPos(e, dom.order.canvas);
    const page = appState.pages[appState.currentPageIndex];
    if (!page) return;

    const scale = dom.order.canvas.width / page.width;
    const x = pos.x / scale;
    const y = pos.y / scale;

    const hitIdx = page.symbols.findIndex((s: any) => x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height);
    if (hitIdx === -1) return;

    if (orderLoopMode) {
        // In loop-marking mode, a canvas tap picks the loop bound. Map the tile
        // to its position in the reading order (a repeated tile picks the first
        // occurrence for the start, and the first occurrence at/after the start
        // for the end — the strip below lets you fine-tune exact repeats).
        const seq = appState.globalSequence;
        const wantStart = appState.round.start === -1 || appState.round.end !== -1;
        const from = wantStart ? 0 : appState.round.start + 1;
        let seqIdx = -1;
        for (let i = from; i < seq.length; i++) {
            if (seq[i].page === appState.currentPageIndex && seq[i].sym === hitIdx) { seqIdx = i; break; }
        }
        if (seqIdx === -1) {
            // Not found after the start — fall back to its first occurrence.
            seqIdx = seq.findIndex(st => st.page === appState.currentPageIndex && st.sym === hitIdx);
        }
        if (seqIdx !== -1) pickLoopStep(seqIdx);
        return;
    }

    // Add to the ONE continuous cross-page reading order. Clicking the
    // same tile again (here or on a later visit to this page) just repeats
    // it — exactly what a chorus / repeated word needs. Normally the tile is
    // appended; with insert mode armed it's spliced in at the marked slot and
    // everything after shifts down (the fix for a missed tile in a long song).
    const step: SequenceStep = { page: appState.currentPageIndex, sym: hitIdx };
    if (orderInsertAt !== -1) {
        const slot = orderInsertAt;
        orderInsertAt++; // advance first so the re-rendered strip draws the
                         // caret after the tile just placed
        insertSequenceSteps(slot, [step]);
        updateOrderInsertUI();
    } else {
        insertSequenceSteps(appState.globalSequence.length, [step]);
    }
}

// --- Round-loop marking at the Order stage ------------------------------
// The loop is stored in appState.round as sequence positions, which line up
// 1:1 with the flat tile list built at the Sync stage, so a loop marked here
// is the same loop the Sync timeline and the round preview use.

function toggleOrderLoopMode() {
    orderLoopMode = !orderLoopMode;
    if (orderLoopMode && orderInsertAt !== -1) {
        orderInsertAt = -1; // loop marking and inserting are exclusive gestures
        updateOrderInsertUI();
    }
    updateOrderLoopUI();
    drawOrderCanvas();
    renderOrderSequenceStrip();
}

function clearRoundLoop() {
    appState.round = { start: -1, end: -1 };
    saveHistoryState();
    updateOrderLoopUI();
    drawOrderCanvas();
    renderOrderSequenceStrip();
}

// One click while marking: first sets the start, second sets the end (a later
// tile), a third starts over from the newly clicked tile.
function pickLoopStep(seqIdx: number) {
    const r = appState.round;
    if (r.start === -1 || r.end !== -1) {
        r.start = seqIdx;
        r.end = -1;
    } else if (seqIdx > r.start) {
        r.end = seqIdx;
    } else if (seqIdx < r.start) {
        // Clicked before the start — treat the earlier tile as the new start
        // and the previous start as the end, so order never matters.
        r.end = r.start;
        r.start = seqIdx;
    } else {
        return; // same tile as start — ignore
    }
    saveHistoryState();
    updateOrderLoopUI();
    drawOrderCanvas();
    renderOrderSequenceStrip();
}

function updateOrderLoopUI() {
    const btn = dom.order.btnLoopToggle;
    const clr = dom.order.btnLoopClear;
    const hint = dom.order.loopHint;
    const strip = dom.order.sequenceStrip;
    if (!btn) return;
    const r = appState.round;
    const hasFull = r.start >= 0 && r.end > r.start;
    btn.classList.toggle('active', orderLoopMode);
    btn.innerHTML = pi('loop') + (orderLoopMode ? 'Done marking' : (hasFull ? 'Edit round loop' : 'Mark round loop'));
    if (clr) clr.style.display = (r.start >= 0) ? 'inline-flex' : 'none';
    if (strip) strip.classList.toggle('loop-picking', orderLoopMode);
    if (hint) {
        if (orderLoopMode) {
            if (r.start === -1) hint.innerHTML = 'Click the tile where the loop <strong>starts</strong> (on the page or in the strip below).';
            else if (r.end === -1) hint.innerHTML = `Loop starts at tile <strong>${r.start + 1}</strong> — now click the tile where it <strong>ends</strong>.`;
            else hint.innerHTML = `Round loop: tile <strong>${r.start + 1}</strong> → <strong>${r.end + 1}</strong>. Click another tile to re-set the start.`;
        } else if (hasFull) {
            hint.innerHTML = `Round loop set: tile <strong>${r.start + 1}</strong> → <strong>${r.end + 1}</strong>. Following voices enter after this section.`;
        } else {
            hint.innerHTML = 'For a musical round: turn this on, then click the tile the loop <strong>starts</strong> on and the tile it <strong>ends</strong> on.';
        }
    }
}

// Robust reading order for a page: cluster tiles into rows using a threshold
// derived from the tiles' own median height (not a fixed 50px, which breaks on
// large/small symbols), then left-to-right within each row.
function readingOrderIndices(page: ProjectPage): number[] {
    const idx = page.symbols.map((_, i) => i);
    if (idx.length === 0) return idx;
    const heights = page.symbols.map(s => s.height).sort((a, b) => a - b);
    const medianH = heights[Math.floor(heights.length / 2)] || 50;
    const rowThreshold = Math.max(20, medianH * 0.6);
    return idx.sort((a, b) => {
        const sA = page.symbols[a], sB = page.symbols[b];
        const yA = sA.y + sA.height / 2, yB = sB.y + sB.height / 2;
        return Math.abs(yA - yB) > rowThreshold ? yA - yB : sA.x - sB.x;
    });
}

function autoOrderPage() {
    // Append THIS page's tiles, in reading order, to the end of the continuous
    // sequence. (Replaces this page's existing steps so re-running is stable.)
    const pageIdx = appState.currentPageIndex;
    const page = appState.pages[pageIdx];
    pruneGlobalSequence(pageIdx, { clearPage: true });
    const steps = readingOrderIndices(page).map(si => ({ page: pageIdx, sym: si }));
    if (steps.length > 0) {
        insertSequenceSteps(appState.globalSequence.length, steps, { stamp: false });
    } else {
        saveHistoryState();
        drawOrderCanvas();
        renderOrderSequenceStrip();
        updateOrderLoopUI();   // a loop on the steps removed went with them
    }
}

function resetOrderPage() {
    // Only clears THIS page's steps from the continuous sequence.
    pruneGlobalSequence(appState.currentPageIndex, { clearPage: true });
    if (dom.order.audio) {
        dom.order.audio.pause();
        dom.order.audio.currentTime = 0;
    }
    saveHistoryState();
    drawOrderCanvas();
    renderOrderSequenceStrip();
    updateOrderLoopUI();   // a loop on the steps removed went with them (KD16)
}
// The reading order to flatten into the Sync/Result list. Uses the continuous
// cross-page sequence; if none was defined, falls back to every tile on every
// page in natural order (e.g. board mode).
function effectiveSequence(): SequenceStep[] {
    ensureGlobalSequence();
    if (appState.globalSequence.length > 0) {
        return appState.globalSequence.filter(st => appState.pages[st.page]?.symbols[st.sym]);
    }
    const seq: SequenceStep[] = [];
    appState.pages.forEach((p, pi) => p.symbols.forEach((_, si) => seq.push({ page: pi, sym: si })));
    return seq;
}

// --- Tile pictures (slice B1) ---
// The pictures of the song's steps, as the Sync and Result views, the preview and the exports show them. Each is a
// derivative, cut from its page or drawn from its own picture at the step's size, held in a bounded cache
// (src/images) under an image key, and shared by every step that shows the same one. A flat entry holds no picture
// of its own: its picture follows from its page or picture, its box and its size, so it is always the one it is cut
// from now (a page whose pictures are put back, a picture replaced).
interface TileRaster { image: HTMLImageElement; url: string; width: number; height: number; close(): void }
/** What the pictures nobody is showing may hold, in decoded bytes. The ones on show are held whatever their size. */
const TILE_PICTURE_BUDGET = 128 * 1024 * 1024;
const tileRasters = new DerivativeCache<TileRaster>(TILE_PICTURE_BUDGET, (r) => r.width * r.height * 4);
const pictureNames = new PictureNames();
/** The keys the Sync or Result view shows, and the ones an export draws: both pinned. */
let shownTileKeys: string[] = [];
let exportTileKeys: string[] = [];

/** The image key of a step's picture: its own picture at its size, or its box cut from its page (null: nothing to cut it from). */
function tileKeyOf(s: SymbolTile): string | null {
    if (s.customImage) return derivativeKey(pictureNames.nameOf(s.customImage), null, s.width, s.height);
    const page = appState.pages[s.pageIndex ?? 0];
    if (!page?.image) return null;
    return derivativeKey(pictureNames.nameOf(page.image), { x: s.x, y: s.y, width: s.width, height: s.height }, s.width, s.height);
}

/** Draw a step's picture as it has always been drawn (its box cut from its page, or its own picture at its size), and decode it once. */
async function makeTileRaster(from: CanvasImageSource, box: Box | null, width: number, height: number): Promise<TileRaster> {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        if (box) ctx.drawImage(from, box.x, box.y, box.width, box.height, 0, 0, width, height);
        // A tile's own picture is often far larger than its tile (a phone photo): made smaller as the image decoder
        // would, it keeps its thin lines instead of breaking them up (slice B2).
        else await drawPictureFittedFine(ctx, from as HTMLImageElement, 0, 0, width, height);
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        (b) => b ? resolve(b) : reject(new Error('A tile picture could not be drawn.')), 'image/png'));
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    try {
        await image.decode();
    } catch (e) {
        URL.revokeObjectURL(url);
        throw e;
    }
    return { image, url, width: canvas.width, height: canvas.height, close: () => URL.revokeObjectURL(url) };
}

/** A step's picture, made if it is not held yet (null when it has none, or it could not be made). */
function prepareTile(s: SymbolTile): Promise<TileRaster | null> {
    const key = tileKeyOf(s);
    if (!key) return Promise.resolve(null);
    // What the key names, taken now: the step may change before the picture is made.
    const from: CanvasImageSource = s.customImage ?? appState.pages[s.pageIndex ?? 0].image;
    const box = s.customImage ? null : { x: s.x, y: s.y, width: s.width, height: s.height };
    const { width, height } = s;
    return tileRasters.prepare(key, () => makeTileRaster(from, box, width, height)).catch((e) => {
        console.warn('A tile picture could not be made; the tile is left out.', e);
        return null;
    });
}

/** Step `i`'s picture, if it is ready: what the preview and the exports draw. */
function tileImage(i: number): HTMLImageElement | undefined {
    const s = appState.symbols[i];
    const key = s ? tileKeyOf(s) : null;
    return key ? tileRasters.getSync(key)?.image : undefined;
}

/** The keys of every step's picture. */
function songTileKeys(): string[] {
    return appState.symbols.map(tileKeyOf).filter((k): k is string => k !== null);
}

/** Hold the pictures the Sync or Result view shows (letting go of the ones it showed before), and make any not made yet. */
async function showSongTiles(): Promise<void> {
    const keys = songTileKeys();
    for (const k of keys) tileRasters.pin(k);
    for (const k of shownTileKeys) tileRasters.unpin(k);
    shownTileKeys = keys;
    await Promise.all(appState.symbols.map(prepareTile));
}

/** Out of the Sync and Result views: their pictures are no longer held, and stay cached while the budget allows. */
function stopShowingSongTiles(): void {
    for (const k of shownTileKeys) tileRasters.unpin(k);
    shownTileKeys = [];
}

/** Put a step's picture in an <img> (a strip, the Sync view's now and next): now if it is ready, else once it is made. */
function showTilePicture(img: HTMLImageElement, s: SymbolTile | undefined): void {
    const key = s ? tileKeyOf(s) : null;
    img.dataset.tileKey = key ?? '';
    const ready = key ? tileRasters.getSync(key) : undefined;
    if (ready) { img.src = ready.url; return; }
    img.removeAttribute('src');
    if (!s || !key) return;
    void prepareTile(s).then((r) => { if (r && img.dataset.tileKey === key) img.src = r.url; });
}

/** A new project: the last one's tile pictures go. */
function forgetTilePictures(): void {
    tileRasters.clear();
    shownTileKeys = [];
    exportTileKeys = [];
    forgetSharpPictures();
}

// --- Sharp tile pictures (slice B2, sharper drawing) ---
// At 1080p a video draws a tile up to three times the size it has on its page (Spotlight; the conveyor's tile being
// sung over twice). Cut from the page, a tile was enlarged on the way, and soft. While an export draws, each tile is
// drawn instead from a picture made at the size it is drawn (src/images/steps.ts): from the board's PDF, drawn again at
// that size, or from the tile's own picture, its original, made smaller. Before the first frame the export's frames
// are drawn once with nothing painted, to learn the largest size each tile is drawn at; those pictures are made and held
// until the export ends, then let go. Drawn at the size it was made, a picture is copied to the frame pixel for pixel.
// A tile with nothing sharper to draw from (a board made of pictures, whose page holds all the detail there is; a tile's
// own picture no larger than its tile) is drawn from its own picture, as before. The preview draws as it always has,
// from the steps' own pictures (a tile's own picture larger than its tile is now made smaller as the image decoder
// would: drawPictureFittedFine).

/** A picture made at the size it is drawn: a canvas, and what it was made from. */
interface SharpPicture { image: HTMLCanvasElement; width: number; height: number; from: 'pdf' | 'picture'; close(): void }
/**
 * What the pictures an export holds may hold together, in decoded bytes: the same as the steps' own pictures may
 * (TILE_PICTURE_BUDGET). `long` (40 pictures) fits in every mode at 1080p, the largest Spotlight's 106 MB. The plan
 * said 256 MB; the benchmark showed the renderer's memory climbing by about that much.
 */
const SHARP_PICTURE_BUDGET = 128 * 1024 * 1024;
const sharpPictures = new DerivativeCache<SharpPicture>(SHARP_PICTURE_BUDGET, (p) => p.width * p.height * 4);
/** The board PDFs sharp pictures are drawn from, open while an export (or a hook drawing a frame) holds pictures. */
const sourcePdfs = new Map<string, Promise<PdfReader>>();
/** The sharp pictures held for the export being made (and by hooks drawing frames), and the frame size the export's were measured at. */
let heldSharpKeys: HeldSharp[] = [];
let sharpHeldFor: string | null = null;
/** How many pictures the last plan made smaller than they are drawn, to keep within the budget. */
let sharpDownsized = 0;

/** Where a tile's sharp pictures come from. */
interface SharpSource {
    /** The picture, whatever its size: the key of its derivatives without the size. */
    source: string;
    box: { x: number; y: number; width: number; height: number } | null;
    /** The tile's box: its picture at scale 1. */
    width: number;
    height: number;
    /** The largest scale its source has detail for. */
    limit: number;
    from: 'pdf' | 'picture';
    make(scale: number): Promise<SharpPicture>;
}

function sharpCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

function sharpPicture(canvas: HTMLCanvasElement, from: SharpPicture['from']): SharpPicture {
    const { width, height } = canvas;
    return { image: canvas, width, height, from, close: () => { canvas.width = 0; canvas.height = 0; } };
}

/** A board PDF, opened from its original bytes (the asset store) the first time a sharp picture is drawn from it. */
function sourcePdf(asset: StoredAsset): Promise<PdfReader> {
    let reader = sourcePdfs.get(asset.id);
    if (!reader) {
        reader = (async () => {
            const pdfjsLib = await loadPdfjs();
            return openPdf((data) => pdfjsLib.getDocument({ data }), await asset.data.arrayBuffer());
        })();
        sourcePdfs.set(asset.id, reader);
        reader.catch(() => sourcePdfs.delete(asset.id));
    }
    return reader;
}

/** What step `s`'s sharp pictures are made from, or null when nothing has more detail than its own picture. */
function sharpSourceOf(s: SymbolTile): SharpSource | null {
    if (!(s.width >= 1) || !(s.height >= 1)) return null;
    if (s.customImage) {
        const img = s.customImage;
        const fitted = fitInside({ x: 0, y: 0, width: s.width, height: s.height }, pictureShape(img));
        const limit = fitted.width > 0 ? img.naturalWidth / fitted.width : 0;
        if (!(limit > 1.01)) return null;
        const { width, height } = s;
        return {
            source: pictureNames.nameOf(img), box: null, width, height, limit, from: 'picture',
            make: async (scale) => {
                const size = sizeAtScale(width, height, scale);
                const canvas = sharpCanvas(size.width, size.height);
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('A tile picture could not be drawn.');
                await drawPictureFittedFine(ctx, img, 0, 0, size.width, size.height);
                return sharpPicture(canvas, 'picture');
            },
        };
    }
    const page = appState.pages[s.pageIndex ?? 0];
    return page ? pdfAreaSource(page, { x: s.x, y: s.y, width: s.width, height: s.height }) : null;
}

/** A part of a page (`box`, in its pixels), drawn again from the board's PDF; null when the page is not from a PDF held. */
function pdfAreaSource(page: ProjectPage, box: { x: number; y: number; width: number; height: number }): SharpSource | null {
    const asset = page.source ? assetStore.get(page.source.asset) : undefined;
    if (!page.source || !asset || asset.kind !== 'pdf' || !(box.width >= 1) || !(box.height >= 1)) return null;
    const pageNumber = page.source.page;
    const pageBox = page.source.pageBox ?? null;   // a page read wider than its own area: the box is in the wider page's pixels
    const pageSize = { width: page.width, height: page.height };
    return {
        source: pdfSourceId(asset.id, pageNumber, 'view', pageBox), box, width: box.width, height: box.height, limit: Infinity, from: 'pdf',
        make: async (scale) => {
            const reader = await sourcePdf(asset);
            // The tile's box is in pixels of the page as the app drew it from this PDF: if the page is not that size,
            // the box is not in its coordinates, and the tile keeps the picture cut from the page.
            const g = await reader.geometry(pageNumber);
            const drawn = sizeWithPageBox({ width: Math.trunc(g.width * PDF_PAGE_SCALE), height: Math.trunc(g.height * PDF_PAGE_SCALE) }, pageBox, PDF_PAGE_SCALE);
            if (drawn.width !== pageSize.width || drawn.height !== pageSize.height) {
                throw new Error(`page ${pageNumber} of the board is not the size the project's page is`);
            }
            const size = sizeAtScale(box.width, box.height, scale);
            const { canvas } = await reader.renderArea(pageNumber, {
                scale: PDF_PAGE_SCALE * scale,
                area: { x: box.x * scale, y: box.y * scale, width: size.width, height: size.height },
                ...(pageBox ? { pageBox } : {}),
                createCanvas: sharpCanvas,
            });
            return sharpPicture(canvas, 'pdf');
        },
    };
}

const sharpKey = (src: SharpSource, scale: number) => {
    const size = sizeAtScale(src.width, src.height, scale);
    return derivativeKey(src.source, src.box, size.width, size.height);
};
/** The picture a sharp source makes, whatever its size. */
const sharpId = (src: SharpSource) => derivativeKey(src.source, src.box, src.width, src.height);

/** While frames are drawn only to learn sizes (measureSharpPictures): each sharp picture's source and largest scale. */
let measuringSharp: Map<string, { src: SharpSource; scale: number }> | null = null;
/** The scales the held pictures were made at, by picture (an export, or a hook drawing a frame, holds them). */
const heldScales = new Map<string, number[]>();

/**
 * The sharp picture to draw step `i` from at `dw` × `dh` pixels: the smallest held that is at least that size (or, if
 * none is, the largest held). Undefined when it needs none, nothing is held, or it has nothing sharper. While frames are
 * only being measured, it notes the size and gives nothing.
 */
function sharpTileFor(i: number, dw: number, dh: number): SharpPicture | undefined {
    if (!measuringSharp && heldSharpKeys.length === 0) return undefined;
    const s = appState.symbols[i];
    const src = s ? sharpSourceOf(s) : null;
    if (!s || !src) return undefined;
    return sharpPictureFor(src, Math.max(dw / s.width, dh / s.height));
}

/** The same, for the part of a page Follow the sheet draws at `scale` frame pixels to a page pixel: a page may be longer than a tile. */
function sharpPageFor(page: ProjectPage, region: { x: number; y: number; width: number; height: number }, scale: number): SharpPicture | undefined {
    if (!measuringSharp && heldSharpKeys.length === 0) return undefined;
    const src = pdfAreaSource(page, region);
    return src ? sharpPictureFor(src, scale, MAX_PAGE_SIDE) : undefined;
}

/** The held picture made from `src` for drawing it at `scale` times its box, as sharpTileFor says. */
function sharpPictureFor(src: SharpSource, scale: number, maxSide?: number): SharpPicture | undefined {
    const need = capScale(scale, src.width, src.height, src.limit, maxSide);
    if (need <= 1 + 1e-6) return undefined;
    const id = sharpId(src);
    if (measuringSharp) {
        const seen = measuringSharp.get(id);
        if (!seen || need > seen.scale) measuringSharp.set(id, { src, scale: need });
        return undefined;
    }
    const scales = heldScales.get(id);
    if (!scales?.length) return undefined;
    const covering = scales.filter((sc) => sc >= need - 1e-6);
    const chosen = covering.length ? Math.min(...covering) : Math.max(...scales);
    const key = sharpKey(src, chosen);
    return sharpPictures.has(key) ? sharpPictures.getSync(key) : undefined;
}

/** The canvas frames are drawn on while they are only measured: the result canvas is never drawn on twice for one frame. */
let measuringCanvas: HTMLCanvasElement | null = null;

/**
 * Draw frames with nothing painted, to learn the size each tile's sharp picture is needed at, as the result canvas is
 * sized now. They are drawn on a canvas of their own that size, put in the result canvas's place while they are, with
 * a clip that lets nothing through, and without frame notes.
 */
function measureSharpPictures(draw: () => void): Map<string, { src: SharpSource; scale: number }> {
    const needs = new Map<string, { src: SharpSource; scale: number }>();
    const shown = dom.result.canvas;
    measuringCanvas ??= document.createElement('canvas');
    measuringCanvas.width = shown.width;
    measuringCanvas.height = shown.height;
    const ctx = measuringCanvas.getContext('2d');
    if (!ctx) return needs;
    const notes = frameNotes;
    frameNotes = null;
    measuringSharp = needs;
    dom.result.canvas = measuringCanvas;
    ctx.save();
    try {
        ctx.beginPath();
        ctx.rect(0, 0, 0, 0);
        ctx.clip();
        draw();
    } finally {
        ctx.restore();
        dom.result.canvas = shown;
        measuringSharp = null;
        frameNotes = notes;
        // Its pixels are let go of (the canvas is kept, empty, for the next time).
        measuringCanvas.width = 0;
        measuringCanvas.height = 0;
    }
    return needs;
}

/** A sharp picture held: its key, and the picture and scale it was made at (to let go of it). */
interface HeldSharp { key: string; id: string; scale: number }

/** Make the pictures measured, within the budget, and hold them; resolves with what is held. One that cannot be made is left out. */
async function holdSharpPictures(needs: Map<string, { src: SharpSource; scale: number }>): Promise<HeldSharp[]> {
    const plan = planWithin([...needs].map(([id, n]) => ({ id, width: n.src.width, height: n.src.height, scale: n.scale })), SHARP_PICTURE_BUDGET);
    sharpDownsized = plan.downsized;
    const held: HeldSharp[] = [];
    await Promise.all([...plan.scales].map(async ([id, scale]) => {
        const { src } = needs.get(id)!;
        if (scale <= 1 + 1e-6) return;
        const key = sharpKey(src, scale);
        sharpPictures.pin(key);
        held.push({ key, id, scale });
        heldScales.set(id, [...(heldScales.get(id) ?? []), scale]);
        await sharpPictures.prepare(key, () => src.make(scale)).catch((e) => {
            console.warn('A sharp tile picture could not be made; the tile is drawn from its own picture.', e);
        });
    }));
    return held;
}

function releaseSharpPictures(held: HeldSharp[]): void {
    for (const h of held) {
        sharpPictures.unpin(h.key);
        const scales = heldScales.get(h.id);
        const at = scales ? scales.indexOf(h.scale) : -1;
        if (scales && at >= 0) scales.splice(at, 1);
        if (scales && !scales.length) heldScales.delete(h.id);
    }
}

/**
 * Before an export's first frame (the result canvas at its size): learn each tile's largest size from every frame the
 * export draws and each tile's first moment (the beat pulse at its largest), and hold those pictures until the export
 * ends. Once per export at a size: a batch of videos measures once.
 */
async function holdExportPictures(durationSec: number): Promise<void> {
    const size = `${dom.result.canvas.width}x${dom.result.canvas.height}`;
    if (sharpHeldFor === size) return;
    sharpHeldFor = size;
    try {
        const frames = Math.ceil(durationSec * 30);
        const needs = measureSharpPictures(() => {
            for (let f = 0; f < frames; f++) drawPreviewFrame(f / 30);
            for (const s of appState.symbols) drawPreviewFrame((s.startTime || 0) - appState.interaction.latencyOffset);
        });
        heldSharpKeys.push(...await holdSharpPictures(needs));
    } catch (e) {
        // A video is still made without them: each tile is drawn from its own picture, as before.
        console.warn('The tile pictures could not be made at the size the video draws them.', e);
    }
}

/**
 * An export has ended: its sharp pictures go, and so do the board PDFs they were drawn from (pdf.js keeps each page's
 * drawing instructions and pictures while a file is open). A classroom computer should not keep memory it is not
 * using; the next export opens the PDF again.
 */
function endExportPictures(): void {
    forgetSharpPictures();
}

/** Nothing is being exported (or a new project): the sharp pictures and the board PDFs they came from go. */
function forgetSharpPictures(): void {
    heldSharpKeys = [];
    heldScales.clear();
    sharpHeldFor = null;
    sharpPictures.clear();
    for (const reader of sourcePdfs.values()) reader.then((r) => r.destroy()).catch(() => undefined);
    sourcePdfs.clear();
}

/**
 * For tests (B2.3): each tile drawn (and each page Follow the sheet draws), what it was drawn from, where, at what size,
 * and the size of the picture it was drawn from (for a page, the part of it the frame shows). Off (null) unless a test
 * turns it on.
 */
interface PictureDraw {
    kind: 'tile' | 'sheet';
    /** The frame's size. */
    frame: [number, number];
    tile: number;
    from: 'pdf' | 'picture' | 'page' | 'own';
    at: [number, number];
    drawn: [number, number];
    source: [number, number];
}
let sharpDrawLog: PictureDraw[] | null = null;

/** Draw step `idx`'s picture at (dx, dy, dw, dh): from its sharp picture when one is held for that size, else its own (`own`). */
function drawTilePicture(
    ctx: CanvasRenderingContext2D, idx: number, own: HTMLImageElement, dx: number, dy: number, dw: number, dh: number, level: number,
) {
    const sym = appState.symbols[idx];
    const sharp = sharpTileFor(idx, dw, dh);
    if (measuringSharp) return;
    sharpDrawLog?.push({
        kind: 'tile', frame: [ctx.canvas.width, ctx.canvas.height], tile: idx,
        from: sharp?.from ?? (sym?.customImage ? 'own' : 'page'), at: [dx, dy], drawn: [dw, dh],
        source: sharp ? [sharp.width, sharp.height] : [own.naturalWidth, own.naturalHeight],
    });
    drawTileMaybeMasked(ctx, sym, own, dx, dy, dw, dh, level, sharp?.image);
}

// Build one flat Sync/Result entry (the step's tile and its metadata) for a sequence step.
function buildFlatSymbolFor(step: SequenceStep, pages: ProjectPage[] = appState.pages): SymbolTile | null {
    const page = pages[step.page];
    const sym = page?.symbols[step.sym];
    if (!sym) return null;
    return {
        globalIndex: 0,
        pageIndex: step.page,
        startTime: 0,
        endTime: 0,
        direction: '',
        ...sym,
        // Mirror the occurrence's scaffold assignment onto the flat entry
        // (after the spread — the source tile carries no removalLevel).
        removalLevel: step.removalLevel,
        // And say which occurrence this entry is (an order nobody set has none).
        occurrenceId: step.id,
    };
}

// Build the flat appState.symbols list (one entry per sequence step, so a
// repeated tile becomes independent entries with their own timing).
function buildFlatSymbols() {
    const order = effectiveSequence();   // may bring an older per-page order up to date first
    ensureIds();
    appState.symbols = [];
    order.forEach(step => {
        const entry = buildFlatSymbolFor(step);
        if (!entry) return;
        entry.globalIndex = appState.symbols.length;
        appState.symbols.push(entry);
    });
}

// A stable key for a source tile, so repeated occurrences share one detected
// mask colour. Location + size identifies the physical tile on its page.
function tileSourceKey(sym: SymbolTile): string {
    return `${sym.pageIndex ?? 0}:${sym.x}:${sym.y}:${sym.width}x${sym.height}`;
}

// Re-stamp each flat symbol's removalLevel from the backing sequence. Used after
// undo/redo, which restores the flat list directly rather than rebuilding it.
function syncFlatRemovalLevels() {
    const seq = effectiveSequence();
    appState.symbols.forEach((s, i) => { s.removalLevel = seq[i]?.removalLevel; });
}

// What a masked tile shows at the given level, for the tile at reading-order
// position `ordinal` (which only matters for the alternating mode).
function scaffoldMaskModeAt(level: number, ordinal: number) {
    return resolveMaskMode(levelMaskMode(appState.scaffold.levelModes, level), ordinal);
}

// Scratch canvas for composing a masked tile at full opacity before it is
// blitted at the caller's fade. Reused across frames.
let _maskScratch: HTMLCanvasElement | null = null;

/**
 * How smoothly to scale a picture drawn at `dw` × `dh` (slice B2): high quality where it is drawn at less than half its
 * size, where the browser's default skips pixels and thin lines break up; otherwise the default. The default is the
 * sharper at enlarging (high quality enlarges more softly), true to the picture down to half its size, and quicker:
 * high quality makes smaller copies of the picture each time it is drawn (a sharp picture, never drawn below 80% of
 * its size, took half as long again to draw with it).
 */
function smoothingFor(pic: HTMLImageElement | HTMLCanvasElement, dw: number, dh: number): ImageSmoothingQuality {
    const w = pic instanceof HTMLImageElement ? pic.naturalWidth : pic.width;
    const h = pic instanceof HTMLImageElement ? pic.naturalHeight : pic.height;
    return w > 0 && h > 0 && Math.max(dw / w, dh / h) < 0.5 ? 'high' : 'low';
}

// Draw a tile crop, covering its content when the occurrence is masked at the
// active scaffold stage. The cover is composed OFFSCREEN at full opacity and
// the result blitted once, because masking after a faded draw can never fully
// hide the content: two source-over passes at alpha o leave o(1-o) of it on
// screen — a readable ghost on every faded conveyor neighbour. Composing first
// means the caller's fade applies to the already-covered tile. How much gets
// covered — all of it, the word, or the picture — is the stage's mask mode;
// the colour is sampled from the tile's own background.
function drawTileMaybeMasked(
    ctx: CanvasRenderingContext2D,
    sym: SymbolTile | undefined,
    img: HTMLImageElement | null | undefined,
    dx: number, dy: number, dw: number, dh: number,
    level: number,
    /** The same picture made larger (slice B2, sharper drawing), drawn in place of `img`; its mask colour is still `img`'s. */
    sharp?: HTMLCanvasElement,
) {
    if (!img) return;
    const pic: HTMLImageElement | HTMLCanvasElement = sharp ?? img;
    const quality = smoothingFor(pic, dw, dh);
    if (!sym || !isMasked(sym.removalLevel, level)) {
        if (sharp && Math.abs(sharp.width - dw) <= 1 && Math.abs(sharp.height - dh) <= 1) {
            // Made at the size it is drawn: copied pixel for pixel, on whole pixels (half a pixel off at most), so
            // nothing blurs it on the way.
            ctx.drawImage(sharp, Math.round(dx + (dw - sharp.width) / 2), Math.round(dy + (dh - sharp.height) / 2));
            return;
        }
        const kept = ctx.imageSmoothingQuality;
        ctx.imageSmoothingQuality = quality;
        ctx.drawImage(pic, dx, dy, dw, dh);
        ctx.imageSmoothingQuality = kept;
        return;
    }
    const w = Math.max(1, Math.ceil(dw)), h = Math.max(1, Math.ceil(dh));
    if (!_maskScratch) _maskScratch = document.createElement('canvas');
    if (_maskScratch.width < w) _maskScratch.width = w;
    if (_maskScratch.height < h) _maskScratch.height = h;
    const oc = _maskScratch.getContext('2d');
    if (!oc) { ctx.drawImage(pic, dx, dy, dw, dh); return; }
    oc.clearRect(0, 0, w, h);
    oc.imageSmoothingQuality = quality;
    oc.drawImage(pic, 0, 0, w, h);
    drawContentMask(oc, tileMaskColor(img, tileKeyOf(sym) ?? tileSourceKey(sym)), 0, 0, w, h,
        scaffoldMaskModeAt(level, sym.globalIndex ?? 0), appState.scaffold.wordBand, frameScale(ctx));
    ctx.drawImage(_maskScratch, 0, 0, w, h, dx, dy, dw, dh);
}

/**
 * While the song's list lines up step for step with the reading order, each entry shows its tile's picture as it is
 * now: a picture replaced in the Define view reaches the song, its strips and its masks (KD14). The entries are
 * otherwise copies made when the list was built, kept so recorded times survive a round trip. The Sync and Result
 * views do this as they open (Finish opens the Sync view).
 */
function refreshFlatPictures() {
    const seq = effectiveSequence();
    if (!flatMatchesSequence(seq)) return;
    seq.forEach((step, i) => {
        const tile = appState.pages[step.page]?.symbols[step.sym];
        if (tile) appState.symbols[i].customImage = tile.customImage;
    });
}

function finishOrderingSymbols() {
    // When the flat Sync list still lines up 1:1 with the (possibly edited)
    // reading order — inserts, moves and removals mirror themselves into it —
    // keep it as-is so recorded timings survive the round trip. Rebuild from
    // scratch only when the two have drifted apart (e.g. tiles redefined).
    if (flatIsCurrent()) {
        appState.symbols.forEach((s, i) => s.globalIndex = i);
        syncFlatRemovalLevels();
    } else {
        // The list is built again. The canon's marks, and with no order drawn the round loop, are places in it: they go
        // with their tiles, found by the step or the tile each entry was made from, or are cleared when their tile is no
        // longer in the song (KD74). A list whose entries say nothing of what they are keeps its marks where they were.
        const keys = () => appState.symbols.map((s) => ({ occurrence: s.occurrenceId, tile: s.id }));
        const before = keys();
        buildFlatSymbols();
        if (appState.symbols.length && before.some((k) => k.occurrence || k.tile)) {
            const place = placesByIdentity(before, keys());
            followSongMarks(appState.globalSequence.length ? null : place, { place, length: before.length });
        }
    }
    if (appState.symbols.length === 0) {
        alert("No tiles in the reading order yet! Tap tiles on the page in the order they should play.");
        return;
    }
    saveHistoryState();
    setupSyncView();
    switchView('sync-view');
}

// --- Sync Logic (New Waveform Editor) ---
function setupSyncView() {
    appState.currentSyncIndex = -1; // -1 means Waiting for First Tap (Intro Mode)
    appState.isRecordingSync = false;
    updateUndoRedoUI();
    appState.interaction.selectedSyncIndex = -1;
    appState.interaction.syncScrollX = 0; // Reset scroll

    // With timings already recorded (a back-to-Order round trip, a resumed
    // project) open straight in fine-tune mode — re-recording stays one click
    // away. Otherwise start in recording mode with the visual cue.
    const hasTimings = hasRecordedTimings();
    dom.sync.visualCue.style.display = hasTimings ? 'none' : 'flex';
    dom.sync.containerFineTuning.style.display = hasTimings ? 'block' : 'none';
    updateNavStripVisibility();
    refreshFlatPictures();
    void showSongTiles();   // the strip and the now-and-next pictures fill in as they are made

    dom.sync.audio.playbackRate = syncPlaybackRate; // keep chosen speed on re-entry
    updateSyncButtonUI();
    renderSymbolNavStrip(); // Prepare, but hidden
    updateTimelineToolsUI();
    updateRoundUI();
    renderScaffoldControls();

    // Draw initial empty timeline (hidden)
    drawSyncTimeline();
    
    // If playing, update frame
    if (appState.preview.animationId) cancelAnimationFrame(appState.preview.animationId);
    
    const animate = () => {
        if(appState.currentView === 'sync-view') {
            const t = dom.sync.audio.currentTime;
            
            // Auto-scroll logic for Viewport
            if (!appState.interaction.isDragging && (appState.isRecordingSync || !dom.sync.audio.paused)) {
                 const zoom = appState.interaction.timelineZoom;
                 const viewportW = dom.sync.timelineContainer.clientWidth;
                 const widthInSecs = viewportW / zoom;
                 
                 // Keep playhead in middle 50%
                 if (t > appState.interaction.syncScrollX + widthInSecs * 0.8) {
                     appState.interaction.syncScrollX = t - widthInSecs * 0.2;
                 }
            }
            drawSyncTimeline();
            appState.preview.animationId = requestAnimationFrame(animate);
        }
    };
    appState.preview.animationId = requestAnimationFrame(animate);
}

// The nav strip is normally a fine-tuning tool, hidden until timings exist —
// but staged scaffold removal assigns stages by tapping these same tiles,
// and that assignment is tile-based, not time-based, so it needs the strip
// available even before the first recording pass finishes.
function updateNavStripVisibility() {
    if (!dom.sync.navStrip) return;
    const hasTimings = hasRecordedTimings();
    const show = hasTimings || appState.scaffold.enabled;
    (dom.sync.navStrip as HTMLElement).style.display = show ? 'flex' : 'none';
}

// NEW: Render the Symbol Navigation Strip
function renderSymbolNavStrip() {
    const container = dom.sync.navStrip;
    container.innerHTML = ''; // Clear

    appState.symbols.forEach((sym, idx) => {
        const div = document.createElement('div');
        div.className = 'nav-symbol-item';
        
        const img = document.createElement('img');
        showTilePicture(img, sym);
        
        const badge = document.createElement('div');
        badge.className = 'number-badge';
        badge.textContent = (idx + 1).toString();
        
        div.appendChild(img);
        div.appendChild(badge);

        // Keyboard-reachable so both timeline selection and scaffold assignment
        // work without a mouse.
        div.tabIndex = 0;
        div.setAttribute('role', 'button');
        div.addEventListener('click', () => handleNavStripTileClick(idx));
        div.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNavStripTileClick(idx); }
        });

        container.appendChild(div);
    });

    // Dynamically apply warnings and badges
    updateNavStripWarnings();
    updateNavStripRoundMarks();
    updateNavStripScaffold();
}

// A nav-strip tap either assigns a scaffold level (when a level is armed) or
// does the ordinary "jump to / select this tile" for timing editing.
function handleNavStripTileClick(idx: number) {
    const sc = appState.scaffold;
    if (sc.enabled && sc.selectedAssignmentLevel > 0) {
        assignScaffoldLevel(idx, sc.selectedAssignmentLevel);
        return;
    }
    appState.interaction.selectedSyncIndex = idx;
    selectTimelineTile(0); // centres the view on the selection
}

// Badge the loop start/end tiles (and tint the tiles in between) in the strip.
function updateNavStripRoundMarks() {
    const items = dom.sync.navStrip.querySelectorAll('.nav-symbol-item');
    const r = appState.round;
    items.forEach((item: HTMLElement, i: number) => {
        item.querySelectorAll('.loop-badge').forEach(b => b.remove());
        item.classList.remove('loop-start', 'loop-end', 'loop-mid');
        if (r.start < 0) return;
        if (i === r.start || (r.end > r.start && i === r.end)) {
            const isStart = i === r.start;
            const b = document.createElement('div');
            b.className = 'loop-badge';
            b.textContent = isStart ? '⟲ start' : 'end';
            b.title = isStart ? 'Round loop start' : 'Round loop end';
            item.appendChild(b);
            item.classList.add(isStart ? 'loop-start' : 'loop-end');
        } else if (r.end > r.start && i > r.start && i < r.end) {
            item.classList.add('loop-mid');
        }
    });
}

// NEW: Update Highlight in Strip
function updateNavStripHighlight() {
    const idx = appState.interaction.selectedSyncIndex;
    const items = dom.sync.navStrip.querySelectorAll('.nav-symbol-item');
    items.forEach((item: HTMLElement, i: number) => {
        if (i === idx) {
             item.classList.add('active');
             item.scrollIntoView({ behavior: pageScroll(), block: 'nearest', inline: 'center' });
        } else {
             item.classList.remove('active');
        }
    });
}

// ---- Staged scaffold removal: assignment + UI ----------------------------

// The last nav tile touched for assignment — the reference for "Apply to
// matching occurrences" (not persisted; a transient editing convenience).
let scaffoldLastTile = -1;

// Ensure there's a real backing SequenceStep for every occurrence, so scaffold
// assignments have somewhere to live and persist. In board mode / when no order
// was drawn, globalSequence is empty and the flat list comes from the synthesized
// fallback; materialize it once before assigning.
function materializeSequenceForScaffold() {
    if (appState.globalSequence.length === 0 && appState.symbols.length > 0) {
        appState.globalSequence = effectiveSequence().map(s => ({ page: s.page, sym: s.sym, removalLevel: s.removalLevel }));
        ensureIds();
        // The flat list was built from this very order: each entry is the tile it was cut
        // from, so it takes the id of the step that now plays that tile. Where the list has
        // stopped matching the pages (a tile deleted or replaced since), an entry whose
        // tile has gone takes none, and a tile with no entry has no recorded time.
        const taken = new Set<number>();
        appState.globalSequence.forEach(step => {
            const tileId = appState.pages[step.page]?.symbols[step.sym]?.id;
            const at = tileId ? appState.symbols.findIndex((sym, i) => !taken.has(i) && sym.id === tileId) : -1;
            if (at >= 0) { taken.add(at); appState.symbols[at].occurrenceId = step.id; }
        });
    }
}

// The backing sequence step for a flat symbol index (a live reference into
// globalSequence, so mutating removalLevel on it sticks).
function scaffoldStepFor(flatIdx: number): SequenceStep | undefined {
    return effectiveSequence()[flatIdx];
}

// Said in both views' lines: the one on show is the one a screen reader reads out (KD26).
function announceScaffold(msg: string) {
    if (dom.scaffold.status) dom.scaffold.status.textContent = msg;
    if (dom.scaffold.resultStatus) dom.scaffold.resultStatus.textContent = msg;
}

// Toggle-assign a single occurrence to a removal level. Re-tapping the same
// level clears it; tapping a different level replaces the former assignment.
function assignScaffoldLevel(flatIdx: number, level: number) {
    materializeSequenceForScaffold();
    const step = scaffoldStepFor(flatIdx);
    const sym = appState.symbols[flatIdx];
    if (!step) return;
    const cur = step.removalLevel || 0;
    let msg: string;
    if (cur === level) {
        step.removalLevel = undefined;
        if (sym) sym.removalLevel = undefined;
        msg = `Tile ${flatIdx + 1} is shown in full again.`;
    } else {
        step.removalLevel = level;
        if (sym) sym.removalLevel = level;
        // What actually shows depends on the ACTIVE stage's mask mode at play
        // time, so promise only the hiding, not a specific treatment.
        msg = `Tile ${flatIdx + 1} is stripped back from stage ${level} onwards.`;
    }
    scaffoldLastTile = flatIdx;
    saveHistoryState();
    updateNavStripScaffold();
    redrawScaffoldPreview();
    // Announce LAST: the strip refresh above rewrites the same aria-live line
    // with the generic status, which was clobbering every per-tap confirmation.
    announceScaffold(msg);
}

// Apply the reference tile's current level to every occurrence of the same
// source symbol. Opt-in only — the default stays occurrence-specific.
function applyScaffoldToMatching() {
    // The remembered tap can go stale (project loaded, order edited); a stale
    // index must fall through to the timeline selection, not act blindly.
    const last = (scaffoldLastTile >= 0 && scaffoldLastTile < appState.symbols.length) ? scaffoldLastTile : -1;
    const target = last >= 0 ? last : appState.interaction.selectedSyncIndex;
    if (target < 0 || !appState.symbols[target]) {
        announceScaffold('Tap a tile first, then use “Apply to matching occurrences”.');
        return;
    }
    materializeSequenceForScaffold();
    const step = scaffoldStepFor(target);
    if (!step) return;
    const level = step.removalLevel; // may be undefined → clears the matches too
    let n = 0;
    appState.globalSequence.forEach(st => {
        if (st.page === step.page && st.sym === step.sym) { st.removalLevel = level; n++; }
    });
    syncFlatRemovalLevels();
    saveHistoryState();
    updateNavStripScaffold();
    redrawScaffoldPreview();
    announceScaffold(level
        ? `Stage ${level} applied to ${n} occurrence(s) of tile ${target + 1}'s symbol.`
        : `Cleared ${n} occurrence(s) of tile ${target + 1}'s symbol.`);
}

function clearScaffoldSelectedLevel() {
    const lvl = appState.scaffold.selectedAssignmentLevel;
    if (!lvl) { announceScaffold('Choose a stage first, then use “Clear selected stage”.'); return; }
    let n = 0;
    appState.globalSequence.forEach(st => { if (st.removalLevel === lvl) { st.removalLevel = undefined; n++; } });
    syncFlatRemovalLevels();
    saveHistoryState();
    updateNavStripScaffold();
    redrawScaffoldPreview();
    announceScaffold(`Cleared ${n} tile(s) from stage ${lvl}.`);
}

function clearAllScaffold() {
    let n = 0;
    appState.globalSequence.forEach(st => { if (st.removalLevel) { st.removalLevel = undefined; n++; } });
    syncFlatRemovalLevels();
    saveHistoryState();
    updateNavStripScaffold();
    redrawScaffoldPreview();
    announceScaffold(`Cleared all ${n} scaffold assignment(s).`);
}

function setScaffoldEnabled(on: boolean) {
    appState.scaffold.enabled = on;
    if (on) materializeSequenceForScaffold();
    else appState.scaffold.selectedAssignmentLevel = 0;
    saveHistoryState();
    renderScaffoldControls();
    redrawScaffoldPreview();
}

function armScaffoldLevel(level: number) {
    const sc = appState.scaffold;
    sc.selectedAssignmentLevel = sc.selectedAssignmentLevel === level ? 0 : level;
    renderScaffoldControls();
}

function addScaffoldLevel() {
    const sc = appState.scaffold;
    if (sc.levelCount >= SCAFFOLD_MAX_LEVELS) return;
    sc.levelCount++;
    saveHistoryState();
    renderScaffoldControls();
    announceScaffold(`Added stage ${sc.levelCount}.`);
}

// Which level the mask-mode picker is editing: the one you have armed for
// assignment if any, otherwise the one you are previewing, otherwise level 1.
// Either way it is the level you are currently looking at or working on.
function scaffoldModeLevel(): number {
    const sc = appState.scaffold;
    return Math.min(sc.levelCount, sc.selectedAssignmentLevel || sc.previewLevel || 1);
}

const SCAFFOLD_MODE_LABELS: Record<ScaffoldMaskMode, { label: string; title: string; says: string }> = {
    symbol: {
        label: 'Picture only',
        title: 'Cover the word, leave the picture — read the symbol',
        says: 'the picture, with the word covered',
    },
    word: {
        label: 'Word only',
        title: 'Cover the picture, leave the word — read the text',
        says: 'the word, with the picture covered',
    },
    alternate: {
        label: 'Alternate',
        title: 'Alternate picture-only and word-only along the song',
        says: 'picture and word alternately along the song',
    },
    blank: {
        label: 'Blank tile',
        title: 'Cover both — the tile keeps its place and colour, nothing else',
        says: 'nothing but the tile itself',
    },
};

function setScaffoldLevelMode(level: number, mode: ScaffoldMaskMode) {
    const sc = appState.scaffold;
    if (level < 1 || level > sc.levelCount) return;
    sc.levelModes[level - 1] = mode;
    // Show what was just chosen — changing a level's look is pointless if you
    // are still previewing a different level.
    sc.previewLevel = level;
    saveHistoryState();
    renderScaffoldControls();
    redrawScaffoldPreview();
    announceScaffold(`Stage ${level} now shows ${SCAFFOLD_MODE_LABELS[mode].says}.`);
}

function setScaffoldWordBand(fraction: number) {
    appState.scaffold.wordBand = clampWordBand(fraction);
    // A persisted field, so it takes an undo step: one per drag, when the slider is let go (its change event).
    renderScaffoldControls();
    redrawScaffoldPreview();
}

// Set which level the preview/single-export shows. Shared by the Sync-stage
// preview buttons and the Preview & Export scaffold-level control.
function setScaffoldPreviewLevel(level: number) {
    appState.scaffold.previewLevel = Math.max(0, Math.min(appState.scaffold.levelCount, level));
    renderScaffoldControls();
    redrawScaffoldPreview();
}

// Redraw whatever preview is currently on screen after a scaffold change.
function redrawScaffoldPreview() {
    if (appState.currentView === 'result-view' && appState.symbols.length) {
        drawPreviewFrame(dom.sync.audio.currentTime || 0);
    }
}

// Badge assigned tiles and dim/hatch the ones hidden at the current preview
// level, in the Sync nav strip.
function updateNavStripScaffold() {
    const strip = dom.sync.navStrip;
    if (!strip) return;
    const sc = appState.scaffold;
    const previewLevel = sc.enabled ? sc.previewLevel : 0;
    const assigning = sc.enabled && sc.selectedAssignmentLevel > 0;
    strip.classList.toggle('scaffold-assigning', assigning);
    // The hatch previews the same split the video draws, so it must follow the
    // Word strip slider rather than a hard-coded band.
    strip.style.setProperty('--scaffold-band', Math.round(clampWordBand(appState.scaffold.wordBand) * 100) + '%');
    const items = strip.querySelectorAll('.nav-symbol-item');
    items.forEach((item: HTMLElement, i: number) => {
        item.querySelectorAll('.scaffold-badge').forEach(b => b.remove());
        item.classList.remove('scaffold-masked', 'mask-blank', 'mask-symbol', 'mask-word');
        const lvl = appState.symbols[i]?.removalLevel || 0;
        if (sc.enabled && lvl > 0) {
            const b = document.createElement('div');
            b.className = 'scaffold-badge';
            b.textContent = 'S' + lvl;
            b.title = `Stripped back from stage ${lvl} onwards`;
            b.setAttribute('aria-label', `Removal stage ${lvl}`);
            item.appendChild(b);
        }
        if (sc.enabled && isMasked(lvl, previewLevel)) {
            // Hatch the part the video actually takes away at this level.
            item.classList.add('scaffold-masked', 'mask-' + scaffoldMaskModeAt(previewLevel, i));
        }
    });
    updateScaffoldStatus();
}

function updateScaffoldStatus() {
    const sc = appState.scaffold;
    if (!dom.scaffold.status || !dom.scaffold.resultStatus) return;
    if (!sc.enabled) { dom.scaffold.status.textContent = dom.scaffold.resultStatus.textContent = ''; return; }
    const assigned = appState.symbols.filter(s => s.removalLevel).length;
    const p = sc.previewLevel === 0
        ? 'full support'
        : `stage ${sc.previewLevel} — stripped tiles show ${SCAFFOLD_MODE_LABELS[levelMaskMode(sc.levelModes, sc.previewLevel)].says}`;
    // The Result view's line says what its preview and its videos show; tiles are assigned on the Sync view (KD26).
    dom.scaffold.resultStatus.textContent = `${assigned} tile(s) assigned. Previewing ${p}.`;
    const lvl = sc.selectedAssignmentLevel;
    if (lvl > 0) {
        const says = SCAFFOLD_MODE_LABELS[levelMaskMode(sc.levelModes, lvl)].says;
        dom.scaffold.status.textContent = `Assigning stage ${lvl}: tap tiles to strip them back from stage ${lvl} onwards, where they show ${says}. ${assigned} tile(s) assigned so far.`;
    } else {
        dom.scaffold.status.textContent = `${assigned} tile(s) assigned. Previewing ${p}. Choose a stage above to start assigning.`;
    }
}

// Build the enable/level/preview controls to match current config. Called on
// entering Sync/Result and after any scaffold state change.
function renderScaffoldControls() {
    const sc = appState.scaffold;
    if (dom.scaffold.enabled) dom.scaffold.enabled.checked = sc.enabled;
    if (dom.scaffold.body) dom.scaffold.body.style.display = sc.enabled ? 'block' : 'none';
    updateNavStripVisibility();

    // Assignment level buttons (1..levelCount).
    const lb = dom.scaffold.levelButtons;
    if (lb) {
        lb.innerHTML = '';
        for (let n = 1; n <= sc.levelCount; n++) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = String(n);
            b.setAttribute('aria-label', `Assign stage ${n}`);
            const on = sc.selectedAssignmentLevel === n;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
            b.addEventListener('click', () => armScaffoldLevel(n));
            lb.appendChild(b);
        }
    }
    if (dom.scaffold.addLevel) dom.scaffold.addLevel.disabled = sc.levelCount >= SCAFFOLD_MAX_LEVELS;

    // Preview level buttons (Full + 1..levelCount) — Sync stage.
    if (dom.scaffold.previewButtons) buildScaffoldPreviewButtons(dom.scaffold.previewButtons);
    // Preview level buttons — Result stage (same previewLevel).
    if (dom.scaffold.resultPreviewButtons) buildScaffoldPreviewButtons(dom.scaffold.resultPreviewButtons);

    // How far the level being worked on strips a tile back, in both panels.
    const modeLevel = scaffoldModeLevel();
    if (dom.scaffold.modeButtons) buildScaffoldModeButtons(dom.scaffold.modeButtons, modeLevel);
    if (dom.scaffold.resultModeButtons) buildScaffoldModeButtons(dom.scaffold.resultModeButtons, modeLevel);
    [dom.scaffold.modeLevel, dom.scaffold.resultModeLevel].forEach(el => {
        if (el) el.textContent = String(modeLevel);
    });

    // The word strip only decides anything when some level actually splits the
    // tile, so it stays out of the way until one does.
    const splits = sc.levelModes.some(m => m === 'symbol' || m === 'word' || m === 'alternate');
    const bandPct = Math.round(clampWordBand(sc.wordBand) * 100);
    [dom.scaffold.bandRow, dom.scaffold.resultBandRow].forEach(el => {
        if (el) (el as HTMLElement).style.display = splits ? '' : 'none';
    });
    [dom.scaffold.wordBand, dom.scaffold.resultWordBand].forEach(el => {
        if (el) {
            el.min = String(Math.round(WORD_BAND_MIN * 100));
            el.max = String(Math.round(WORD_BAND_MAX * 100));
            if (Number(el.value) !== bandPct) el.value = String(bandPct);
        }
    });
    [dom.scaffold.bandValue, dom.scaffold.resultBandValue].forEach(el => {
        if (el) el.textContent = `bottom ${bandPct}% of the tile`;
    });

    // Result-stage section: the feature can be switched on right here as well as
    // at the Sync stage, so the export screen is self-sufficient.
    if (dom.scaffold.resultEnabled) dom.scaffold.resultEnabled.checked = sc.enabled;
    if (dom.scaffold.resultDisabledNote) dom.scaffold.resultDisabledNote.style.display = sc.enabled ? 'none' : 'block';
    if (dom.scaffold.resultControls) (dom.scaffold.resultControls as HTMLElement).style.display = sc.enabled ? '' : 'none';
    if (dom.scaffold.btnProgressive) (dom.scaffold.btnProgressive as HTMLButtonElement).disabled = !sc.enabled;
    if (dom.scaffold.btnExportStages) (dom.scaffold.btnExportStages as HTMLButtonElement).disabled = !sc.enabled;
    renderStagePicker();

    updateNavStripScaffold();
}

function buildScaffoldPreviewButtons(container: HTMLElement) {
    const sc = appState.scaffold;
    container.innerHTML = '';
    const mk = (n: number, label: string) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        const on = sc.previewLevel === n;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => setScaffoldPreviewLevel(n));
        container.appendChild(b);
    };
    mk(0, 'Full support');
    for (let n = 1; n <= sc.levelCount; n++) mk(n, 'Stage ' + n);
}

function buildScaffoldModeButtons(container: HTMLElement, level: number) {
    const current = levelMaskMode(appState.scaffold.levelModes, level);
    container.innerHTML = '';
    (['symbol', 'word', 'alternate', 'blank'] as ScaffoldMaskMode[]).forEach(mode => {
        const meta = SCAFFOLD_MODE_LABELS[mode];
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = meta.label;
        b.title = meta.title;
        const on = current === mode;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => setScaffoldLevelMode(level, mode));
        container.appendChild(b);
    });
}

function drawSyncTimeline() {
    const canvas = dom.sync.timelineCanvas;
    const ctx = canvas.getContext('2d');
    const zoom = appState.interaction.timelineZoom;
    const buffer = appState.audioBuffer;
    
    if (!ctx) return;
    
    // Viewport Size
    const viewportW = dom.sync.timelineContainer.clientWidth;
    const viewportH = dom.sync.timelineContainer.clientHeight;
    
    // Ensure canvas matches visual size
    if (canvas.width !== viewportW || canvas.height !== viewportH) {
        canvas.width = viewportW;
        canvas.height = viewportH;
    }
    
    ctx.clearRect(0, 0, viewportW, viewportH);
    ctx.fillStyle = '#1a1a1e';
    ctx.fillRect(0,0,viewportW, viewportH);
    // Without a song (none was given, or it could not be read) the timeline is empty, not the last song's (KD82).
    if (!buffer) return;
    
    // Determine Time Range to Draw
    const startTime = appState.interaction.syncScrollX;
    const endTime = startTime + (viewportW / zoom);
    
    // Draw Waveform for visible range
    ctx.strokeStyle = '#555';
    ctx.beginPath();
    const data = buffer.getChannelData(0);
    const amp = viewportH / 3;
    const midY = viewportH / 2;
    
    // Draw loop: iterate pixels x from 0 to viewportW
    for(let x=0; x<viewportW; x+=2) {
        const timeAtPixel = startTime + (x / zoom);
        const sIdx = Math.floor(timeAtPixel * buffer.sampleRate);
        
        if (sIdx >= 0 && sIdx < data.length) {
            const v = data[sIdx];
            ctx.moveTo(x, midY - v*amp);
            ctx.lineTo(x, midY + v*amp);
        }
    }
    ctx.stroke();

    // Shade the round loop section + flag its start/end so it's obvious.
    const r = appState.round;
    if (r.start >= 0 && r.end > r.start && appState.symbols[r.start] && appState.symbols[r.end]) {
        const loopS = appState.symbols[r.start].startTime || 0;
        const loopE = appState.symbols[r.end].startTime || 0;
        const lx = (loopS - startTime) * zoom;
        const rx = (loopE - startTime) * zoom;
        if (rx > 0 && lx < viewportW) {
            ctx.fillStyle = 'rgba(129, 140, 248, 0.20)';
            ctx.fillRect(lx, 0, rx - lx, viewportH);
            ctx.strokeStyle = '#818cf8';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 3]);
            ctx.beginPath();
            ctx.moveTo(lx, 0); ctx.lineTo(lx, viewportH);
            ctx.moveTo(rx, 0); ctx.lineTo(rx, viewportH);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#c7cbff';
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('⟲ LOOP START', lx + 5, 13);
            ctx.textAlign = 'right';
            ctx.fillText('LOOP END', rx - 5, 13);
            ctx.textAlign = 'left';
        }
    }

    // Draw Range Bars (Symbols)
    const barY = 30;
    const barH = viewportH - 60;
    
    appState.symbols.forEach((sym, i) => {
        let start = sym.startTime;
        let end = sym.endTime;
        
        // If end not set, default to next start
        if (!end) end = (i < appState.symbols.length-1) ? appState.symbols[i+1].startTime : buffer.duration;
        if (end <= start) end = start + 0.1;
        
        // Culling: check if visible
        if (end < startTime || start > endTime) return;
        
        const sx = (start - startTime) * zoom;
        const width = (end - start) * zoom;
        
        // Color coding
        if (i < appState.currentSyncIndex) ctx.fillStyle = 'rgba(52, 168, 83, 0.6)'; // Past: Green
        else if (i === appState.currentSyncIndex) ctx.fillStyle = 'rgba(234, 67, 53, 0.6)'; // Current: Red
        else ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'; // Future: Gray
        
        ctx.fillRect(sx, barY, Math.max(2, width), barH);
        
        // Border & Handle
        if (i === appState.interaction.selectedSyncIndex) {
            ctx.strokeStyle = '#FFD700';
            ctx.lineWidth = 3;
        } else {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
        }
        ctx.strokeRect(sx, barY, Math.max(2, width), barH);
        
        // Text Label
        if (width > 20) {
            ctx.fillStyle = '#fff';
            ctx.font = '12px sans-serif';
            ctx.fillText((i+1).toString(), sx + 5, barY + 20);
        }
    });
    
    // Playhead
    const currentTime = dom.sync.audio.currentTime;
    if (currentTime >= startTime && currentTime <= endTime) {
        const px = (currentTime - startTime) * zoom;
        ctx.strokeStyle = '#fff'; 
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, viewportH); ctx.stroke();
    }
}

/** Whether any tile has a recorded time: tile 1 may start at 0 s and still be timed (KD20). */
function hasRecordedTimings(): boolean {
    return appState.symbols.some(s => (s.startTime || 0) > 0 || (s.endTime || 0) > 0);
}

function handleSyncTapAction() {
    if (!appState.isRecordingSync) {
        // A new recording replaces the timings there are, so with some recorded it asks first, as Reset Recording does:
        // one press of the button, or of Space, must not wipe them (KD19).
        if (hasRecordedTimings()) {
            showConfirm({
                title: 'Record the song again?',
                message: 'A new recording replaces the timings you recorded for this song. When it ends, Undo brings the old ones back.',
                confirmText: 'Record again',
                danger: false,
                onConfirm: beginRecording,
            });
            return;
        }
        beginRecording();
    } else {
        // Tap to Advance
        const time = dom.sync.audio.currentTime;
        // Reaction-time compensation, scaled by playback speed (slower song =
        // less song-time passes during the same human reaction, so less to shave).
        const reactionComp = -0.15 * syncPlaybackRate;
        const adjustedTime = Math.max(0, time + reactionComp);
        
        const idx = appState.currentSyncIndex;
        
        if (idx === -1) {
            // First Tap: End Intro, Start Symbol 0
            if (appState.symbols.length > 0) {
                 appState.symbols[0].startTime = adjustedTime;
                 appState.currentSyncIndex = 0;
            }
        } else if (idx < appState.symbols.length) {
            // End current, start next
            appState.symbols[idx].endTime = adjustedTime;
            if (idx + 1 < appState.symbols.length) {
                appState.symbols[idx + 1].startTime = adjustedTime;
            }
            appState.currentSyncIndex++;

            if (appState.currentSyncIndex >= appState.symbols.length) {
                finishSync();
            }
        }
        updateSyncButtonUI();
    }
}

/** Start a recording: the song from the top, every tile untimed until its tap. */
function beginRecording() {
    if (appState.isRecordingSync || appState.currentView !== 'sync-view') return;
    // The project as it was is the step Undo comes back to once the recording ends (taken before it starts, so the
    // recording's own state is never a step of its own).
    saveHistoryState();
    appState.isRecordingSync = true;
    appState.currentSyncIndex = -1; // Wait for first tap (Intro mode)

    // UI: Recording Mode Active
    dom.sync.visualCue.style.display = 'flex';
    dom.sync.containerFineTuning.style.display = 'none';
    updateNavStripVisibility();

    dom.sync.audio.currentTime = 0;
    dom.sync.audio.playbackRate = syncPlaybackRate;
    // play() reports a failure by rejecting. The song being paused before it starts (a tap taken at once, or leaving
    // the view) is not one, as in playPreview; anything else is left to surface as before.
    dom.sync.audio.play().catch((err: unknown) => {
        if ((err as { name?: string } | null)?.name === 'AbortError') return;
        throw err;
    });

    // Reset timings to 0 (will be overwritten).
    appState.symbols.forEach(s => { s.startTime = 0; s.endTime = 0; });
    updateSyncButtonUI();
    updateUndoRedoUI();   // unavailable until the recording ends (KD42)
}

/**
 * A recording left before its last tap, by going to another view: the song stops (switchView pauses it), what was
 * tapped stays, and that is one undo step, so Undo brings back the timings from before the recording.
 */
function endRecordingEarly() {
    if (!appState.isRecordingSync) return;
    appState.isRecordingSync = false;
    appState.currentSyncIndex = -1;
    saveHistoryState();
}

function updateSyncButtonUI() {
    const btn = dom.sync.btnRecord;
    
    // Update visual preview cue
    const currentIdx = appState.currentSyncIndex;
    if (currentIdx >= 0 && appState.symbols[currentIdx]) {
        dom.sync.labelProgress.textContent = `Symbol ${currentIdx + 1} / ${appState.symbols.length}`;
        showTilePicture(dom.sync.imgCurrent, appState.symbols[currentIdx]);
        dom.sync.imgCurrent.style.opacity = "1";
    } else {
        // Before the first tile the line says nothing (it said "INTRO (Wait...)"): the Now box is empty and Next shows
        // tile 1, which says it. After the last tile, "Finished".
        dom.sync.labelProgress.textContent = currentIdx === -1 ? '' : 'Finished';
        dom.sync.imgCurrent.style.opacity = "0";
    }
    
    // Show Next
    const nextIdx = currentIdx + 1;
    if (appState.symbols[nextIdx]) {
        showTilePicture(dom.sync.imgNext, appState.symbols[nextIdx]);
        dom.sync.imgNext.style.opacity = "1";
    } else {
        dom.sync.imgNext.style.opacity = "0.2"; 
    }

    // The Record tile: a picture over the words, like every other control.
    // data-state lets the stylesheet colour it: yellow to start, pink while
    // recording, lavender (an everyday tool, not "go on") once timings exist.
    const setRecordTile = (icon: string, words: string, state: 'start' | 'recording' | 'again') => {
        btn.innerHTML = pi(icon) + '<span class="tile-label">' + words + '</span>';
        btn.dataset.state = state;
    };
    if (appState.isRecordingSync) {
        if (currentIdx === -1) {
            setRecordTile('tap', "TAP TO START FIRST SYMBOL", 'recording');
        } else {
            setRecordTile('tap', "TAP TO PLACE NEXT", 'recording');
        }
        btn.classList.add('recording');
    } else {
        // Not recording
        // With any timing recorded (tile 1 may start at 0 s), show "Re-record" (KD20)
        if (hasRecordedTimings()) {
             setRecordTile('restart', "RE-RECORD SYNC", 'again');
        } else {
             setRecordTile('record', "START RECORDING (TAP)", 'start');
        }
        btn.classList.remove('recording');
    }
}

function finishSync() {
    appState.isRecordingSync = false;
    dom.sync.audio.pause();
    saveHistoryState();   // the recording is one undo step (and Undo is back, KD42)
    
    // Transition to Edit Mode
    dom.sync.visualCue.style.display = 'none';
    dom.sync.containerFineTuning.style.display = 'block';
    updateNavStripVisibility();

    updateSyncButtonUI();
    renderSymbolNavStrip(); // Refresh strip
    // Select first symbol to start editing
    appState.interaction.selectedSyncIndex = 0;
    selectTimelineTile(0);
}
function resetSync() {
    appState.isRecordingSync = false;
    appState.currentSyncIndex = -1;
    appState.interaction.selectedSyncIndex = -1;
    dom.sync.audio.pause(); dom.sync.audio.currentTime = 0;
    // Reset all times
    saveHistoryState();
    appState.symbols.forEach(s => { s.startTime = 0; s.endTime = 0; });
    
    // Reset UI to Record Mode
    dom.sync.visualCue.style.display = 'flex';
    dom.sync.containerFineTuning.style.display = 'none';
    updateNavStripVisibility();

    updateSyncButtonUI();
    saveHistoryState();   // clearing the timings is one undo step (and Undo is back, KD42)
}

// Timeline Navigation Functions
function selectTimelineTile(delta: number) {
    const len = appState.symbols.length;
    if (len === 0) return;
    
    let newIdx = appState.interaction.selectedSyncIndex + delta;
    if (newIdx < 0) newIdx = 0;
    if (newIdx >= len) newIdx = len - 1;
    
    appState.interaction.selectedSyncIndex = newIdx;
    
    // Auto-scroll to tile
    const sym = appState.symbols[newIdx];
    // Center it in Viewport
    const zoom = appState.interaction.timelineZoom;
    const viewportW = dom.sync.timelineContainer.clientWidth;
    const widthInSecs = viewportW / zoom;
    appState.interaction.syncScrollX = Math.max(0, sym.startTime - widthInSecs / 2);
    
    updateTimelineToolsUI();
    updateNavStripHighlight(); // Update the strip logic
    drawSyncTimeline();
}

// Mark the round loop's start/end. While tapping, that's the tile you're on
// right now (currentSyncIndex); while fine-tuning, it's the selected tile.
function setRoundMarker(which: 'start' | 'end') {
    const idx = appState.isRecordingSync ? appState.currentSyncIndex : appState.interaction.selectedSyncIndex;
    if (idx === -1) {
        alert(appState.isRecordingSync
            ? 'Start tapping first — then mark the loop start/end on the tile you\'re on.'
            : 'Select a tile on the timeline first, then set it as the loop start or end.');
        return;
    }
    const r = appState.round;
    if (which === 'start') {
        r.start = idx;
        if (r.end !== -1 && r.end <= r.start) r.end = -1; // end must come after start
    } else {
        if (r.start === -1) { alert('Set the loop start first.'); return; }
        if (idx <= r.start) { alert('The loop end must be a tile after the loop start.'); return; }
        r.end = idx;
    }
    updateRoundUI();
    drawSyncTimeline();
    commitEdit();   // each mark is an undo step (KD70); during a recording, the recording's own steps hold it
}

// Show the current loop range and the round interval it implies.
function updateRoundUI() {
    const label = dom.sync.roundRangeLabel;
    if (!label) return;
    const r = appState.round;
    // The strip's marks follow the loop in every state: whole, a start alone, and none (KD17).
    updateNavStripRoundMarks();
    if (r.start === -1) { label.textContent = 'No loop set — tap a tile, then "Set loop start".'; return; }
    const startTile = `Tile ${r.start + 1}`;
    if (r.end === -1) { label.textContent = `Loop start: ${startTile} — now set the loop end.`; return; }
    const gap = roundGapSeconds();
    label.textContent = `Loop: Tile ${r.start + 1} → ${r.end + 1} (2nd voice enters ${gap.toFixed(1)}s later) — turn on “Round” at the Preview step to use it.`;
}

// --- Canon geometry -------------------------------------------------------
// A canon needs TWO independent choices per following voice, and conflating
// them is the classic way to get a canon that sounds wrong:
//   • its ENTRY  — the leader tile that fires it (canonEntries), i.e. WHEN
//   • its PHRASE — the stretch of the line it actually sings (canonStarts /
//     canonEnds), i.e. WHAT it sings from that moment on.
// v is 1-based over the following voices: v=1 is Voice 2.

// Are per-voice phrases switched on? When they aren't, every following voice
// sings the whole line and the stored picks are simply parked, not applied.
function canonPhrasesOn(): boolean {
    return !!appState.styleConfig.canonPhrasesEnabled;
}

// First tile of voice v's sung phrase.
function canonPhraseStart(v: number): number {
    if (!canonPhrasesOn()) return 0;
    const maxIdx = Math.max(0, appState.symbols.length - 1);
    const s = appState.styleConfig.canonStarts?.[v - 1] ?? 0;
    return Math.max(0, Math.min(maxIdx, s));
}

// Last tile of voice v's sung phrase (inclusive). -1 stored = sing to the end.
function canonPhraseEnd(v: number): number {
    const maxIdx = Math.max(0, appState.symbols.length - 1);
    if (!canonPhrasesOn()) return maxIdx;
    const e = appState.styleConfig.canonEnds?.[v - 1] ?? -1;
    if (e < 0) return maxIdx;
    return Math.max(canonPhraseStart(v), Math.min(maxIdx, e));
}

// Whether following voice v comes in at all. -1 is no entry: an edit cleared it (KD71), its tile removed or moved where
// no entry can be, and the voice is left out of the preview, the video and the canon's timings until an entry is picked
// again. The leader always sings.
function canonHasEntry(v: number): boolean {
    return v <= 0 || (appState.styleConfig.canonEntries?.[v - 1] ?? v * 2) >= 0;
}

// Entry tile of voice v, as a 0-based index into the leader's line.
function canonEntryIndex(v: number): number {
    if (v <= 0) return 0;
    const maxIdx = Math.max(0, appState.symbols.length - 1);
    return Math.max(0, Math.min(maxIdx, appState.styleConfig.canonEntries?.[v - 1] ?? v * 2));
}

// Absolute song time at which voice v fires — the moment the leader arrives at
// that voice's entry tile. Used for count-ins and preview jumps, which are
// genuinely time quantities; the canon's own alignment is not (see below).
function canonEntryTime(v: number): number {
    const syms = appState.symbols;
    if (!syms.length) return 0;
    return syms[canonEntryIndex(v)]?.startTime || 0;
}

// How many TILES voice v sits behind the leader.
//
// This is the heart of the canon, and it is counted in tiles — never seconds.
// The voice must be on the first tile of its phrase at the moment the leader
// reaches its entry tile, so the gap is entry - phraseStart, and it stays that
// gap for the whole song: when the leader steps to the next symbol, every voice
// steps to its own next symbol.
//
// A seconds-based shift cannot hold that. Tiles are hand-tapped and differ in
// length, so a fixed time offset puts a follower part-way through a tile and it
// drifts further out of step with every symbol that passes. These voice rows are
// a visual conductor telling each group which symbol to sing *now*, so they have
// to move together, on the beat, a whole number of symbols apart.
//
// Signed on purpose: a voice entering early on a later phrase runs ahead of the
// leader, which is a legitimate setup.
function canonTileOffset(v: number): number {
    if (v <= 0) return 0;
    return canonEntryIndex(v) - canonPhraseStart(v);
}

// --- Canon tail loop ------------------------------------------------------
// A canon that simply stops leaves each voice trailing off alone. The usual
// resolution is a short tail phrase everyone repeats until the last voice has
// caught up, so the piece ends together. Counted in tiles, like the rest of it.

function canonLoopBounds(): { start: number; end: number; len: number } | null {
    const c = appState.styleConfig;
    const maxIdx = Math.max(0, appState.symbols.length - 1);
    const a = c.canonLoopStart ?? -1, b = c.canonLoopEnd ?? -1;
    if (a < 0 || b < 0 || !appState.symbols.length) return null;
    const start = Math.max(0, Math.min(maxIdx, a));
    const end = Math.max(start, Math.min(maxIdx, b));
    return { start, end, len: end - start + 1 };
}

// How far behind the LAST voice is — the gap the leader has to fill.
function canonMaxOffset(): number {
    const voices = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2));
    let m = 0;
    for (let v = 1; v < voices; v++) if (canonHasEntry(v)) m = Math.max(m, canonTileOffset(v));
    return m;
}

// How many times voice v repeats the tail phrase.
//
// This is not a free parameter. A voice N tiles behind needs exactly N tiles of
// vamp from everyone ahead of it before it can catch up, so the leader repeats
// ceil(maxOffset / loopLength) times and each following voice repeats
// proportionally fewer — which lands every voice on its final tile at the same
// moment. canonLoopRepeats overrides the leader's count; the others follow it.
function canonLoopRepeatsFor(v: number): number {
    const loop = canonLoopBounds();
    if (!loop) return 0;
    const set = appState.styleConfig.canonLoopRepeats || 0;
    const leaderReps = set > 0 ? set : Math.ceil(canonMaxOffset() / loop.len);
    return Math.max(0, leaderReps - Math.round(canonTileOffset(v) / loop.len));
}

// Song time at which the leader's line runs out.
function canonLeadEndTime(): number {
    const syms = appState.symbols;
    if (!syms.length) return 0;
    const last = syms[syms.length - 1];
    return last.endTime || last.startTime || 0;
}

// The tile a following voice is on once the leader has stopped — it is that many
// tiles short of the end, and has the rest of its phrase still to sing.
function canonTileAtLeadEnd(v: number): number {
    return Math.max(0, appState.symbols.length - 1) - canonTileOffset(v);
}

// Which tile voice v is on at song time t.
//
// A canon has two regimes, because it outlives the leader:
//
//  • While the leader is still singing, the voice is LOCKED to it — exactly
//    canonTileOffset symbols behind, changing symbol on the same beat.
//
//  • Once the leader's line runs out the voice is on its own, and walks out the
//    rest of its phrase at those tiles' OWN recorded lengths. It must not fall
//    back to an average tile length: a canon does not have to span the whole
//    song, so a voice entering late — say halfway through the second A of an
//    ABA — does most of its singing after the leader has stopped, and that tail
//    is exactly the stretch that would lose the song's real rhythm. The tail is
//    also what extends the finished video past the original song length.
//
// The two regimes meet continuously: the tail is anchored so that at the instant
// the leader ends, the voice is on the same tile both ways.
// The upper end is clamped to the voice's last phrase tile — once it is done it
// holds there. The lower end is deliberately NOT clamped: a value below the
// phrase start is how the caller knows the voice has not come in yet and should
// be showing its count-in.
function canonVoiceTileAt(v: number, t: number): number {
    const syms = appState.symbols;
    if (!syms.length) return -1;
    // The unison finish overrides everything once it starts: from that instant
    // every voice sings the same tile, which is what makes it a unison rather
    // than three voices happening to stop at once.
    if (canonUnisonOn()) {
        const u = canonUnisonTileAt(t);
        if (u >= 0) return u;
    }
    const lastIdx = syms.length - 1;
    const pEnd = v === 0 ? lastIdx : canonPhraseEnd(v);
    const loop = canonLoopBounds();
    const reps = loop ? canonLoopRepeatsFor(v) : 0;

    // Once a voice has finished its phrase it either holds the last tile, or —
    // if an ending loop is set — sings that phrase round again for its share of
    // repeats, at the phrase's own recorded tile lengths. The leader needs this
    // as much as anyone: activeIndexAt clamps at the final tile, so without a
    // clock of its own the leader would simply stop while the others sang on.
    const phraseEndT = canonPhraseEndTime(v);
    if (t >= phraseEndT) {
        if (!loop || reps <= 0) return pEnd;
        const loopDur = canonLoopDuration();
        if (loopDur <= 0) return pEnd;
        const over = t - phraseEndT;
        if (over >= reps * loopDur) return loop.end;     // ending is over: hold
        let x = over % loopDur;
        for (let i = loop.start; i <= loop.end; i++) {
            const d = Math.max(0.02, (syms[i].endTime || 0) - (syms[i].startTime || 0));
            if (x < d) return i;
            x -= d;
        }
        return loop.end;
    }

    const hold = (k: number) => Math.min(k, pEnd);
    const off = canonTileOffset(v);
    const leadEndT = canonLeadEndTime();
    if (t <= leadEndT) return hold(activeIndexAt(t) - off);
    const idxAtEnd = canonTileAtLeadEnd(v);
    if (idxAtEnd >= lastIdx) return hold(lastIdx);   // ran ahead: nothing left to walk out
    // Anchor at the moment this voice ENTERED its current tile (the instant the
    // leader entered its own last tile), not at the leader's end. Anchoring at
    // the end would restart the tile's clock and leave it on screen for longer
    // than it was ever sung for; this way the tile lasts exactly its recorded
    // length and every tile after it follows at its own.
    return hold(activeIndexAt(t - (syms[lastIdx].startTime || 0) + (syms[idxAtEnd].startTime || 0)));
}

// When voice v finishes its phrase, in absolute song time. Keeps an export
// running until the last voice has actually stopped singing — for a late entry
// that is well past the end of the leader's audio.
// Total recorded length of the tail phrase, at its own tile durations.
function canonLoopDuration(): number {
    const loop = canonLoopBounds();
    const syms = appState.symbols;
    if (!loop || !syms.length) return 0;
    let d = 0;
    for (let i = loop.start; i <= loop.end; i++) {
        const t = syms[i];
        if (!t) continue;
        d += Math.max(0.02, (t.endTime || 0) - (t.startTime || 0));
    }
    return d;
}

// Wall time at which voice v finishes the LAST TILE OF ITS PHRASE, before any
// vamping. Everything about the ending is measured from here.
function canonPhraseEndTime(v: number): number {
    const syms = appState.symbols;
    if (!syms.length) return 0;
    const lastIdx = syms.length - 1;
    const off = canonTileOffset(v);
    const pEnd = v === 0 ? lastIdx : canonPhraseEnd(v);
    const idxAtEnd = canonTileAtLeadEnd(v);
    const tileEnd = (k: number) => syms[k] ? (syms[k].endTime || syms[k].startTime || 0) : 0;
    if (pEnd <= idxAtEnd) {
        // Finishes while the leader is still going — when the leader's own index
        // has carried past that tile.
        return tileEnd(Math.max(0, Math.min(lastIdx, pEnd + off)));
    }
    // Finishes in the tail, on its own rhythm — same anchor as canonVoiceTileAt.
    const anchorDst = syms[Math.max(0, Math.min(lastIdx, idxAtEnd))].startTime || 0;
    return (syms[lastIdx].startTime || 0) + (tileEnd(pEnd) - anchorDst);
}

// When voice v stops singing altogether: its phrase, plus its share of the
// ending loop. This is what an export has to run to.
function canonVoiceEndTime(v: number): number {
    const base = canonPhraseEndTime(v) + canonLoopRepeatsFor(v) * canonLoopDuration();
    // With a unison finish every voice runs to the same end: the shared final
    // pass, which starts only once the last of them has run out.
    if (canonUnisonOn()) return canonUnisonStartTime() + canonLoopDuration();
    return base;
}

// Is the optional unison finish actually in play? It needs an ending loop to
// sing — without one there is no phrase for the voices to meet on.
function canonUnisonOn(): boolean {
    return !!appState.styleConfig.canonUnisonFinish && !!canonLoopBounds();
}

/**
 * When the round-out ends and the shared unison pass begins: the moment the
 * LAST voice has finished its own share of the loop. Everyone waits on that
 * instant, so the final phrase lands on the same tile for every voice — which
 * is the whole point of ending in unison rather than merely at the same time.
 */
function canonUnisonStartTime(): number {
    const voices = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2));
    const loopDur = canonLoopDuration();
    let t = 0;
    for (let v = 0; v < voices; v++) {
        if (canonHasEntry(v)) t = Math.max(t, canonPhraseEndTime(v) + canonLoopRepeatsFor(v) * loopDur);
    }
    return t;
}

// Which tile the shared unison pass is on at time t, or -1 if it has not begun.
// Every voice reads this, so they move together by construction.
function canonUnisonTileAt(t: number): number {
    const loop = canonLoopBounds();
    const syms = appState.symbols;
    if (!loop || !syms.length) return -1;
    const start = canonUnisonStartTime();
    if (t < start) return -1;
    let x = t - start;
    const dur = canonLoopDuration();
    if (dur <= 0 || x >= dur) return loop.end;   // pass complete: hold, together
    for (let i = loop.start; i <= loop.end; i++) {
        const d = Math.max(0.02, (syms[i].endTime || 0) - (syms[i].startTime || 0));
        if (x < d) return i;
        x -= d;
    }
    return loop.end;
}

// Average time between consecutive tiles — used to give the canon count-in a
// musical length independent of how far apart the voices enter.
function avgTileDuration(): number {
    const syms = appState.symbols;
    if (syms.length < 2) return 0.5;
    const span = (syms[syms.length - 1].startTime || 0) - (syms[0].startTime || 0);
    return span > 0.05 ? span / (syms.length - 1) : 0.5;
}

// The round's entry interval in seconds: the length of the marked loop section.
function roundGapSeconds(): number {
    const r = appState.round;
    const syms = appState.symbols;
    if (r.start >= 0 && r.end > r.start && syms[r.start] && syms[r.end]) {
        const g = (syms[r.end].startTime || 0) - (syms[r.start].startTime || 0);
        if (g > 0.05) return g;
    }
    return Math.max(0.1, appState.styleConfig.roundGap || 4); // fallback to the seconds slider
}

// True once a loop section has been fully marked at the Sync stage.
function hasRoundLoop(): boolean {
    const r = appState.round;
    return r.start >= 0 && r.end > r.start && !!appState.symbols[r.start] && !!appState.symbols[r.end];
}

// When the leader finishes the whole line — the last tile's end time.
function roundLineEndTime(): number {
    const syms = appState.symbols;
    if (!syms.length) return 0;
    const last = syms[syms.length - 1];
    return last.endTime || last.startTime || 0;
}

// The marked loop phrase as an absolute start time + duration. This is the
// short "vamp" a voice repeats once it has finished its line, so the round
// resolves in unison instead of freezing on the last tile. Returns null if no
// usable loop is marked.
function roundPhraseSpan(): { startT: number; dur: number } | null {
    if (!hasRoundLoop()) return null;
    const r = appState.round;
    const syms = appState.symbols;
    const startT = syms[r.start].startTime || 0;
    const tiles = Math.max(1, r.end - r.start);
    const avgTile = ((syms[r.end].startTime || 0) - startT) / tiles;
    const endT = (syms[r.end].endTime && syms[r.end].endTime > (syms[r.end].startTime || 0))
        ? syms[r.end].endTime
        : (syms[r.end].startTime || 0) + avgTile; // fall back if the last tile has no end
    const dur = endT - startT;
    return dur > 0.05 ? { startT, dur } : null;
}

/** The closest a tile's start may come to the previous tile's start, or to its own end. */
const SYNC_MIN_GAP = 0.01;

/**
 * Where a tile's start may go: at or after 0 s, at least SYNC_MIN_GAP after the previous tile's start, and at least
 * SYNC_MIN_GAP before its own end, so no tile is left ending before it starts (KD21, KD22). A tile with no end yet
 * (its time not recorded) has no upper bound. Null when the tile has no room to move at all.
 */
function syncStartBounds(idx: number): { lo: number; hi: number } | null {
    const sym = appState.symbols[idx];
    if (!sym) return null;
    const lo = idx > 0 ? Math.max(0, (appState.symbols[idx - 1].startTime || 0) + SYNC_MIN_GAP) : 0;
    const hi = (sym.endTime || 0) > 0 ? sym.endTime - SYNC_MIN_GAP : Infinity;
    return hi >= lo ? { lo, hi } : null;
}

/** Move a tile's start to `t`, kept within its bounds; the previous tile ends where it now starts. */
function setSyncStart(idx: number, t: number) {
    const bounds = syncStartBounds(idx);
    if (!bounds) return;
    const start = Math.min(bounds.hi, Math.max(bounds.lo, t));
    appState.symbols[idx].startTime = start;
    if (idx > 0) appState.symbols[idx - 1].endTime = start;
}

function nudgeSelectedTile(dt: number) {
    const idx = appState.interaction.selectedSyncIndex;
    if (idx === -1) return;
    const sym = appState.symbols[idx];
    if (!sym) return;
    setSyncStart(idx, (sym.startTime || 0) + dt);
    saveHistoryStateSoon(idx);   // a run of nudges is one undo step (KD70), holding nothing else (KD72)

    ensureSyncTileVisible(idx);
    updateTimelineToolsUI();
    drawSyncTimeline();
}

// Scroll the timeline just enough to keep a tile on screen (used while nudging
// so keyboard adjustments never push the tile out of view).
function ensureSyncTileVisible(idx: number) {
    const sym = appState.symbols[idx];
    if (!sym) return;
    const zoom = appState.interaction.timelineZoom;
    const viewportW = dom.sync.timelineContainer.clientWidth;
    if (!zoom || !viewportW) return;
    const widthInSecs = viewportW / zoom;
    const margin = widthInSecs * 0.12;
    const left = appState.interaction.syncScrollX;
    const right = left + widthInSecs;
    if (sym.startTime < left + margin) {
        appState.interaction.syncScrollX = Math.max(0, sym.startTime - margin);
    } else if (sym.startTime > right - margin) {
        appState.interaction.syncScrollX = Math.max(0, sym.startTime - widthInSecs + margin);
    }
}

function updateTimelineToolsUI() {
    const idx = appState.interaction.selectedSyncIndex;
    const container = dom.sync.containerProp;
    const input = dom.sync.inputDirection;
    
    if (idx === -1) {
        dom.sync.labelTlSelected.textContent = "Select a Tile";
        dom.sync.btnNudgeLBack.disabled = true;
        dom.sync.btnNudgeSBack.disabled = true;
        dom.sync.btnNudgeSFwd.disabled = true;
        dom.sync.btnNudgeLFwd.disabled = true;
        container.style.display = 'none';
    } else {
        const sym = appState.symbols[idx];
        const t = sym.startTime.toFixed(2);
        dom.sync.labelTlSelected.textContent = `Tile ${idx+1} @ ${t}s`;
        dom.sync.btnNudgeLBack.disabled = false;
        dom.sync.btnNudgeSBack.disabled = false;
        dom.sync.btnNudgeSFwd.disabled = false;
        dom.sync.btnNudgeLFwd.disabled = false;
        
        // Show Direction Input
        container.style.display = 'block';
        input.value = sym.direction || '';
    }
    updateNavStripHighlight(); // Sync strip highlight
    updateNavStripWarnings(); // Update timing warning badges and borders
}

// Timeline Drag Logic
function handleTimelineMouseDown(e: MouseEvent | TouchEvent) {
    const pos = getPointerPos(e, dom.sync.timelineCanvas);
    const x = pos.x;
    
    const zoom = appState.interaction.timelineZoom;
    const time = appState.interaction.syncScrollX + (x / zoom);
    
    // Find closest symbol start line
    let closestIdx = -1;

    appState.symbols.forEach((sym, i) => {
        // Start handle check (tolerance 0.2s)
        if (Math.abs(sym.startTime - time) < 0.2) {
             closestIdx = i;
        } else if (time > sym.startTime && time < sym.endTime) {
             // Clicked inside
             closestIdx = i;
        }
    });

    if (closestIdx !== -1) {
        if (e.cancelable) e.preventDefault();
        appState.interaction.timelineDragIndex = closestIdx;
        appState.interaction.selectedSyncIndex = closestIdx;
        appState.interaction.isDragging = true;
        updateTimelineToolsUI();
    } else {
        // Drag Background to Pan
        appState.interaction.dragAction = 'pan-timeline';
        appState.interaction.dragStart = {x: pos.x, y: 0};
        appState.interaction.isDragging = true;
    }
    drawSyncTimeline();
}

function handleTimelineMouseMove(e: MouseEvent | TouchEvent) {
    if (!appState.interaction.isDragging) return;
    
    const pos = getPointerPos(e, dom.sync.timelineCanvas);
    const zoom = appState.interaction.timelineZoom;
    
    if (appState.interaction.dragAction === 'pan-timeline') {
        if (e.type === 'touchmove' && e.cancelable) e.preventDefault();
        const dx = pos.x - appState.interaction.dragStart.x;
        const dt = dx / zoom;
        appState.interaction.syncScrollX = Math.max(0, appState.interaction.syncScrollX - dt);
        appState.interaction.dragStart.x = pos.x;
    } else if (appState.interaction.timelineDragIndex !== -1) {
        if (e.type === 'touchmove' && e.cancelable) e.preventDefault();
        const x = pos.x;
        const time = Math.max(0, appState.interaction.syncScrollX + (x / zoom));
        const idx = appState.interaction.timelineDragIndex;

        // The tile's start follows the pointer within its bounds (after the previous start, before its own end, so
        // it never reaches the next tile either); the previous tile ends where it starts.
        setSyncStart(idx, time);
        appState.interaction.timelineMoved = true;
        updateTimelineToolsUI();
    }
    
    drawSyncTimeline();
}

function handleTimelineMouseUp() {
    const moved = appState.interaction.timelineDragIndex !== -1 && appState.interaction.timelineMoved;
    appState.interaction.isDragging = false;
    appState.interaction.timelineDragIndex = -1;
    appState.interaction.timelineMoved = false;
    appState.interaction.dragAction = 'none';
    if (moved) commitEdit();   // one drag of a tile's start is one undo step, taken as it is let go (KD70)
}

// --- Preview Logic ---
// --- Visual Settings control helpers (shared by live editing & sync-back) ---

// Format each slider's read-out badge in human terms (percent / px / seconds).
function formatStyleBadges() {
    document.querySelectorAll('.setting-val[data-for]').forEach((span: Element) => {
        const el = span as HTMLElement;
        const input = document.getElementById(el.dataset.for!) as HTMLInputElement | null;
        if (!input) return;
        const v = parseFloat(input.value);
        const fmt = el.dataset.format;
        el.textContent = fmt === 'percent' ? Math.round(v * 100) + '%'
            : fmt === 'px' ? Math.round(v) + 'px'
            : fmt === 'seconds' ? v.toFixed(1) + 's'
            : input.value;
    });
}

// Read the selected value of a segmented (button-group) picker.
function segGet(key: string): number {
    const active = document.querySelector(`.seg-group[data-style="${key}"] button.active`) as HTMLElement | null;
    return active ? parseInt(active.dataset.value!) : 0;
}
// Select a value in a segmented picker.
function segSet(key: string, val: number) {
    document.querySelectorAll(`.seg-group[data-style="${key}"] button`).forEach(b => {
        b.classList.toggle('active', parseInt((b as HTMLElement).dataset.value!) === val);
    });
}

// Push the current styleConfig onto every control so the panel always shows the
// real values (e.g. after loading a project or reopening the Result view).
// `canonPicker` false leaves the canon's entry picker as it is: bringing it in step clamps the entries to the board's
// tiles (normalizeCanonEntries), as the Result view does when it is set up and as a change to any style control does.
// Opening a project, or an Undo, leaves the entries as the file or the snapshot has them, so a project opened and
// saved again is saved as it was.
function syncStyleControls(canonPicker = true) {
    const c = appState.styleConfig;
    const set = (el: HTMLInputElement | null, v: string | number) => { if (el) el.value = String(v); };
    set(dom.result.styleBg as HTMLInputElement, c.backgroundColor);
    set(dom.result.styleActiveScale as HTMLInputElement, c.activeScale);
    set(dom.result.styleNextScale as HTMLInputElement, c.nextScale);
    set(dom.result.styleNextOpacity as HTMLInputElement, c.nextOpacity);
    set(dom.result.stylePrevScale as HTMLInputElement, c.prevScale);
    set(dom.result.stylePrevOpacity as HTMLInputElement, c.prevOpacity);
    set(dom.result.styleSpacing as HTMLInputElement, c.spacing);
    (dom.result.styleDurationFill as HTMLInputElement).checked = !!c.durationFill;
    (dom.result.styleActiveCard as HTMLInputElement).checked = !!c.activeCard;
    (dom.result.styleBeatPulse as HTMLInputElement).checked = !!c.beatPulse;
    if (dom.result.styleReduceAnimation) (dom.result.styleReduceAnimation as HTMLSelectElement).value = c.reduceAnimation ?? 'device';
    set(dom.result.styleRoundGap as HTMLInputElement, c.roundGap);
    // Round feature controls.
    (dom.result.styleRoundEnabled as HTMLInputElement).checked = !!c.roundEnabled;
    (dom.result.styleRoundCountdown as HTMLInputElement).checked = c.roundCountdown !== false;
    (dom.result.styleRoundCountin as HTMLSelectElement).value = String(c.roundCountInBeats || 4);
    segSet('roundVoices', c.roundVoices || 2);
    // Canon feature controls.
    (dom.result.styleCanonEnabled as HTMLInputElement).checked = !!c.canonEnabled;
    (dom.result.styleCanonCountdown as HTMLInputElement).checked = c.canonCountdown !== false;
    (dom.result.styleCanonCountin as HTMLSelectElement).value = String(c.canonCountInBeats || 4);
    segSet('canonVoices', c.canonVoices || 2);
    segSet('nextCount', c.nextCount);
    segSet('prevCount', c.prevCount);
    // The button lit is the presentation the board is shown in (shownMode). A tune written on the stave is shown as its
    // sheet or in lanes: the other presentations are not offered, and a note says why. The lanes are for such a tune and
    // for a board of bells (lanesWay), and for nothing else; where they cannot be shown just now, their buttons are
    // not to be had and a second note says why.
    const stave = isStaveBoard();
    const way = lanesWay();
    const lanesOk = !!way?.board;
    segSet('displayMode', Math.max(0, PRESENTATION_MODES.indexOf(shownMode(c.presentationMode))));
    document.querySelectorAll<HTMLButtonElement>('.seg-group[data-style="displayMode"] button').forEach((b) => {
        const mode = PRESENTATION_MODES[Number(b.dataset.value)];
        b.hidden = isLanesStyle(mode) && !way;
        b.disabled = isLanesStyle(mode) ? !!way && !lanesOk : stave && mode !== 'sheet';
    });
    // Where the lanes can show the board they are its first two styles, as they are the one its video starts in: seen
    // first, read first and reached first. Where they cannot (another kind of board, which is not shown them, or bells
    // in a key the stave does not write, which sees them greyed) they are where the page has them, after the six. They
    // are moved only when they are not already in place, since a button moved loses the focus.
    const styles = document.querySelector<HTMLElement>('.seg-group[data-style="displayMode"]');
    if (styles) {
        const lanes = LANES_STYLES.map((m) => styles.querySelector<HTMLButtonElement>(`button[data-value="${PRESENTATION_MODES.indexOf(m)}"]`))
            .filter((b): b is HTMLButtonElement => b !== null);
        const all = [...styles.children];
        const at = lanesOk ? all.slice(0, lanes.length) : all.slice(all.length - lanes.length);
        if (!lanes.every((b, i) => at[i] === b)) {
            if (lanesOk) styles.prepend(...lanes);
            else styles.append(...lanes);
        }
    }
    const sheetNote = document.getElementById('stave-sheet-only');
    if (sheetNote) sheetNote.hidden = !stave;
    const lanesNote = document.getElementById('lanes-not-now');
    // Why the lanes are not to be had just now, in the words of the board it is said of (a tune on the stave, or bells).
    if (lanesNote && way && !lanesOk) lanesNote.textContent = way.why;
    if (lanesNote) lanesNote.hidden = !way || lanesOk;
    segSet('exportRes', parseInt(c.exportRes || '720', 10));
    segSet('canonLoopRepeats', c.canonLoopRepeats || 0);
    // Conveyor-only settings (Main tile, Next/Previous tiles, Extra cues) only
    // make sense for the conveyor itself — every other presentation mode owns
    // its whole frame the way Follow-the-sheet always did, so the same class
    // that used to mean "sheet mode" now means "any full-frame mode".
    dom.result.settingsPanel?.classList.toggle('sheet-active', c.presentationMode !== 'conveyor');
    applyModeOptions(c.presentationMode);
    syncStylePicker();   // the groups on offer changed with the mode
    (dom.result.styleRoundGap as HTMLInputElement).disabled = !c.roundEnabled || hasRoundLoop();
    if (dom.result.roundSettings) {
        dom.result.roundSettings.style.opacity = c.roundEnabled ? '1' : '0.5';
        dom.result.roundSettings.setAttribute('aria-disabled', c.roundEnabled ? 'false' : 'true');
    }
    if (dom.result.canonSettings) {
        dom.result.canonSettings.style.opacity = c.canonEnabled ? '1' : '0.5';
        dom.result.canonSettings.setAttribute('aria-disabled', c.canonEnabled ? 'false' : 'true');
    }
    if (canonPicker) updateCanonEntryUI();
    updateRoundCanonStatus();
    formatStyleBadges();
}

// Backfill the round/canon fields for projects/snapshots saved before the two
// features were split, so drawing and the controls never hit undefined values.
/**
 * `savedStyle` is the raw styleConfig from a project file or history snapshot,
 * when this call follows a load. It is needed because the merge onto the live
 * defaults hides which keys the file actually carried — a field the file never
 * had still reads as a boolean afterwards.
 */
function normalizeRoundConfig(savedStyle?: any) {
    const c = appState.styleConfig;
    if (!Array.isArray(c.canonEntries)) c.canonEntries = [2, 4, 6];
    if (typeof c.canonEnabled !== 'boolean') c.canonEnabled = false;
    c.roundVoices = Math.max(2, Math.min(3, c.roundVoices || 2));
    c.canonVoices = Math.max(2, Math.min(4, c.canonVoices || 2));
    // Per-voice phrases became opt-in after they shipped always-on. A file saved
    // before the switch existed carries no flag, so infer it from its picks:
    // anything other than "every voice sings the whole line" means a phrase was
    // deliberately set up, and it has to keep playing that way.
    const hadFlag = !!savedStyle && Object.prototype.hasOwnProperty.call(savedStyle, 'canonPhrasesEnabled');
    if (savedStyle && !hadFlag) {
        const starts = Array.isArray(savedStyle.canonStarts) ? savedStyle.canonStarts : [];
        const ends = Array.isArray(savedStyle.canonEnds) ? savedStyle.canonEnds : [];
        c.canonPhrasesEnabled = starts.some((s: number) => (s ?? 0) > 0) || ends.some((e: number) => (e ?? -1) >= 0);
    } else if (typeof c.canonPhrasesEnabled !== 'boolean') {
        c.canonPhrasesEnabled = false;
    }
    // The unison finish has no legacy equivalent to infer — a file that predates
    // it simply never had one. Reset rather than merge, or a project loaded
    // after one that used it would silently inherit an ending it never had.
    if (savedStyle && !Object.prototype.hasOwnProperty.call(savedStyle, 'canonUnisonFinish')) {
        c.canonUnisonFinish = false;
    } else if (typeof c.canonUnisonFinish !== 'boolean') {
        c.canonUnisonFinish = false;
    }
}

// A project saved before presentationMode existed only ever had the
// sheetMode boolean; anything else not in the known list (a future version's
// mode this build doesn't understand, or garbage) falls back to the plain
// conveyor rather than silently picking an arbitrary mode. sheetMode is kept
// in sync afterwards purely for the field's own sake — nothing live reads it.
function normalizePresentationMode() {
    const c = appState.styleConfig;
    if (!(PRESENTATION_MODES as readonly string[]).includes(c.presentationMode)) {
        c.presentationMode = c.sheetMode ? 'sheet' : 'conveyor';
    }
    c.sheetMode = sheetModeOf(c.presentationMode);
}

// Clamp the stored canon entries to the available tiles and keep them in
// singing order (each following voice strictly after the previous one). A voice
// with no entry (-1, KD71) keeps none, and the others keep their order around it.
function normalizeCanonEntries() {
    const c = appState.styleConfig;
    const maxIdx = Math.max(1, appState.symbols.length - 1); // 0-based tile index cap
    if (!Array.isArray(c.canonEntries)) c.canonEntries = [2, 4, 6];
    let prev = 0;
    for (let i = 0; i < c.canonEntries.length; i++) {
        if (c.canonEntries[i] < 0) { c.canonEntries[i] = -1; continue; }
        let v = Math.round(c.canonEntries[i] ?? (i + 1) * 2);
        v = Math.max(1, Math.min(maxIdx, v));               // never tile 1 (the leader's start)
        if (prev > 0 && v <= prev) v = Math.min(maxIdx, prev + 1);
        c.canonEntries[i] = v;
        prev = v;
    }
    // Sung phrases are clamped independently of the entries — a voice may enter
    // anywhere and sing any stretch of the line, so the only rules are "inside
    // the tile list" and "start no later than end". Files saved before phrases
    // existed have no arrays at all and default to the whole line from tile 1.
    // Tail loop lives in the same tile coordinates and needs the same clamping.
    const li = Math.max(0, appState.symbols.length - 1);
    if (typeof c.canonLoopStart !== 'number') c.canonLoopStart = -1;
    if (typeof c.canonLoopEnd !== 'number') c.canonLoopEnd = -1;
    if (c.canonLoopStart >= 0) {
        c.canonLoopStart = Math.min(li, Math.max(0, Math.round(c.canonLoopStart)));
        if (c.canonLoopEnd >= 0) c.canonLoopEnd = Math.min(li, Math.max(c.canonLoopStart, Math.round(c.canonLoopEnd)));
    } else { c.canonLoopEnd = -1; }
    if (typeof c.canonLoopRepeats !== 'number' || c.canonLoopRepeats < 0) c.canonLoopRepeats = 0;
    if (!Array.isArray(c.canonStarts)) c.canonStarts = [0, 0, 0];
    if (!Array.isArray(c.canonEnds)) c.canonEnds = [-1, -1, -1];
    for (let i = 0; i < 3; i++) {
        const s = Math.max(0, Math.min(maxIdx, Math.round(c.canonStarts[i] ?? 0)));
        c.canonStarts[i] = s;
        const e = Math.round(c.canonEnds[i] ?? -1);
        c.canonEnds[i] = e < 0 ? -1 : Math.max(s, Math.min(maxIdx, e));
    }
}

// Which following voice the canon picker strips currently set (1 = Voice 2).
let canonPickVoice = 1;
// True once a phrase start has been tapped and we're waiting for its end tap.
let canonPhrasePicking = false;

// Keep the canon picker in step with the tile count / voice count.
function updateCanonEntryUI() {
    normalizeCanonEntries();
    const followers = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2)) - 1;
    if (canonPickVoice > followers) canonPickVoice = followers;
    renderCanonVoiceButtons();
    refreshTriggerBadges();
}

// Voice chooser for the canon picker — one button per following voice, tinted
// with that voice's row colour so the badge on the strip matches.
function renderCanonVoiceButtons() {
    const holder = dom.result.canonVoiceButtons as HTMLElement | null;
    if (!holder) return;
    holder.innerHTML = '';
    const followers = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2)) - 1;
    for (let v = 1; v <= followers; v++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = canonHasEntry(v) ? `Voice ${v + 1}` : `Voice ${v + 1} · no entry`;
        const on = canonPickVoice === v;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
        if (on) { b.style.background = voiceUi(v).bg; b.style.color = voiceUi(v).fg; }
        b.addEventListener('click', () => {
            canonPickVoice = v;
            canonPhrasePicking = false;   // don't let a pending end-tap land on the new voice
            renderCanonVoiceButtons();
            refreshTriggerBadges();
        });
        holder.appendChild(b);
    }
}

// Build the tap-a-tile strips for the Round loop phrase and the Canon entry
// points. Rebuilt when the Result view opens (the tile list may have changed).
function renderTriggerStrips() {
    const build = (holder: HTMLElement | null, onPick: (i: number) => void, label: (i: number) => string) => {
        if (!holder) return;
        holder.innerHTML = '';
        appState.symbols.forEach((sym, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'trigger-tile';
            b.title = label(i);
            b.setAttribute('aria-label', label(i));
            const img = document.createElement('img');
            showTilePicture(img, sym);
            img.alt = '';
            b.appendChild(img);
            const num = document.createElement('span');
            num.className = 'trigger-num';
            num.textContent = String(i + 1);
            b.appendChild(num);
            b.addEventListener('click', () => onPick(i));
            holder.appendChild(b);
        });
    };
    build(dom.result.roundPickStrip, pickRoundLoopTile, i => `Tile ${i + 1} — tap to mark the loop phrase`);
    build(dom.result.canonPickStrip, pickCanonEntryTile, i => `Tile ${i + 1} — tap to set the chosen voice's entry`);
    build(dom.result.canonPhraseStrip, pickCanonPhraseTile, i => `Tile ${i + 1} — tap to set the phrase the chosen voice sings`);
    build(dom.result.canonLoopStrip, pickCanonLoopTile, i => `Tile ${i + 1} — tap to set the ending loop`);
    refreshTriggerBadges();
}

// Tap logic for the round strip: first tap = phrase start, second (later) tap =
// phrase end; tapping again once complete starts a fresh phrase.
function pickRoundLoopTile(i: number) {
    const r = appState.round;
    if (r.start === -1 || (r.start !== -1 && r.end !== -1)) {
        appState.round = { start: i, end: -1 };
    } else if (i > r.start) {
        appState.round = { start: r.start, end: i };
    } else {
        appState.round = { start: i, end: -1 };   // earlier tile → restart from there
    }
    afterTriggerPointChange();
}

// Tap logic for the canon strip: the tapped tile is authoritative for the armed
// voice; earlier voices are pulled strictly earlier and later voices pushed
// strictly later so the singing order always holds.
function pickCanonEntryTile(i: number) {
    const c = appState.styleConfig;
    const maxIdx = Math.max(1, appState.symbols.length - 1);
    // Each voice needs one tile per earlier voice, so the earliest slot voice
    // N+1 can take is tile index N (and never the leader's first tile).
    const idx = Math.max(canonPickVoice, Math.min(maxIdx, i));
    c.canonEntries[canonPickVoice - 1] = idx;
    // A voice with no entry (KD71) is passed over: it gets one only when it is picked itself.
    let next = idx;
    for (let v = canonPickVoice - 2; v >= 0; v--) {
        if (c.canonEntries[v] < 0) continue;
        if (c.canonEntries[v] >= next) c.canonEntries[v] = next - 1;
        next = c.canonEntries[v];
    }
    let prev = idx;
    for (let v = canonPickVoice; v < c.canonEntries.length; v++) {
        if (c.canonEntries[v] < 0) continue;
        if (c.canonEntries[v] <= prev) c.canonEntries[v] = Math.min(maxIdx, prev + 1);
        prev = c.canonEntries[v];
    }
    renderCanonVoiceButtons();   // a voice picked again no longer says it has no entry
    afterTriggerPointChange();
}

// Tap logic for the canon phrase strip: first tap sets where the armed voice
// starts singing, a second later tap sets where it stops, and tapping an earlier
// tile starts a fresh phrase — the same two-tap gesture as the round strip.
// Entirely independent of the entry strip: when a voice comes in and what it
// sings once it does are two different decisions.
function pickCanonPhraseTile(i: number) {
    const c = appState.styleConfig;
    const slot = canonPickVoice - 1;
    const start = c.canonStarts[slot] ?? 0;
    if (c.canonEnds[slot] === -1 && canonPhrasePicking && i > start) {
        c.canonEnds[slot] = i;                 // completes the phrase
        canonPhrasePicking = false;
    } else {
        c.canonStarts[slot] = i;               // (re)start the phrase here
        c.canonEnds[slot] = -1;                // …running to the end until a second tap
        canonPhrasePicking = true;
    }
    afterTriggerPointChange();
}

// Tap logic for the ending-loop strip: first tap sets the phrase start, a second
// later tap sets its end. Same two-tap gesture as the round and phrase strips.
let canonLoopPicking = false;
function pickCanonLoopTile(i: number) {
    const c = appState.styleConfig;
    if (canonLoopPicking && c.canonLoopStart >= 0 && i > c.canonLoopStart) {
        c.canonLoopEnd = i;
        canonLoopPicking = false;
    } else {
        c.canonLoopStart = i;
        c.canonLoopEnd = -1;
        canonLoopPicking = true;
    }
    afterTriggerPointChange();
}

function clearCanonLoop() {
    const c = appState.styleConfig;
    c.canonLoopStart = -1;
    c.canonLoopEnd = -1;
    canonLoopPicking = false;
    afterTriggerPointChange();
}

// Refresh everything that reflects the trigger points, after a pick/clear.
function afterTriggerPointChange() {
    commitEdit();   // a pick or a clear in the round and canon pickers is an undo step (KD70)
    refreshTriggerBadges();
    updateRoundCanonStatus();
    (dom.result.styleRoundGap as HTMLInputElement).disabled = !appState.styleConfig.roundEnabled || hasRoundLoop();
    updateRoundUI();            // Sync-stage label + nav-strip marks stay in step
    if (!appState.preview.isPlaying && appState.currentView === 'result-view') {
        drawPreviewFrame(dom.sync.audio.currentTime || 0);
    }
}

// Badge the picked tiles in both strips: loop start/end (+ tinted phrase) on
// the round strip, colour-coded voice entries on the canon strip.
function refreshTriggerBadges() {
    const r = appState.round;
    const roundStrip = dom.result.roundPickStrip as HTMLElement | null;
    if (roundStrip) {
        roundStrip.querySelectorAll('.trigger-tile').forEach((el: HTMLElement, i: number) => {
            el.querySelectorAll('.trigger-badge').forEach(b => b.remove());
            el.classList.remove('loop-in', 'picked');
            const isStart = i === r.start, isEnd = r.end !== -1 && i === r.end;
            if (isStart || isEnd) {
                el.classList.add('picked');
                const b = document.createElement('span');
                b.className = 'trigger-badge';
                b.textContent = isStart ? '⟲ start' : 'end';
                el.appendChild(b);
            } else if (r.start !== -1 && r.end !== -1 && i > r.start && i < r.end) {
                el.classList.add('loop-in');
            }
        });
    }
    const canonStrip = dom.result.canonPickStrip as HTMLElement | null;
    if (canonStrip) {
        const c = appState.styleConfig;
        const followers = Math.max(2, Math.min(4, c.canonVoices || 2)) - 1;
        canonStrip.querySelectorAll('.trigger-tile').forEach((el: HTMLElement, i: number) => {
            el.querySelectorAll('.trigger-badge').forEach(b => b.remove());
            el.classList.remove('picked');
            for (let v = 1; v <= followers; v++) {
                if (c.canonEntries[v - 1] === i) {
                    el.classList.add('picked');
                    const b = document.createElement('span');
                    b.className = 'trigger-badge';
                    b.textContent = 'V' + (v + 1);
                    b.style.background = voiceUi(v).bg;
                    b.style.color = voiceUi(v).fg;
                    el.appendChild(b);
                }
            }
        });
    }
    // Ending-loop strip: one phrase shared by every voice, so it is not per-voice.
    const loopStrip = dom.result.canonLoopStrip as HTMLElement | null;
    if (loopStrip) {
        const lb = canonLoopBounds();
        loopStrip.querySelectorAll('.trigger-tile').forEach((el: HTMLElement, i: number) => {
            el.querySelectorAll('.trigger-badge').forEach(b => b.remove());
            el.classList.remove('picked', 'loop-in');
            if (!lb) return;
            if (i === lb.start || i === lb.end) {
                el.classList.add('picked');
                const b = document.createElement('span');
                b.className = 'trigger-badge';
                b.textContent = i === lb.start ? '⟲ loop' : 'end';
                el.appendChild(b);
            } else if (i > lb.start && i < lb.end) {
                el.classList.add('loop-in');
            }
        });
    }

    // Phrase strip shows only the ARMED voice's phrase — overlaying every voice's
    // phrase would be unreadable, and you can only edit one at a time anyway.
    const phraseStrip = dom.result.canonPhraseStrip as HTMLElement | null;
    if (phraseStrip) {
        const tint = voiceUi(canonPickVoice);
        const s = canonPhraseStart(canonPickVoice);
        const e = canonPhraseEnd(canonPickVoice);
        const openEnded = (appState.styleConfig.canonEnds?.[canonPickVoice - 1] ?? -1) < 0;
        phraseStrip.querySelectorAll('.trigger-tile').forEach((el: HTMLElement, i: number) => {
            el.querySelectorAll('.trigger-badge').forEach(b => b.remove());
            el.classList.remove('picked', 'loop-in');
            const isStart = i === s;
            const isEnd = !openEnded && i === e;
            if (isStart || isEnd) {
                el.classList.add('picked');
                const b = document.createElement('span');
                b.className = 'trigger-badge';
                b.textContent = isStart ? `V${canonPickVoice + 1} sings` : 'to here';
                b.style.background = tint.bg;
                b.style.color = tint.fg;
                el.appendChild(b);
            } else {
                if (i > s && i <= e) el.classList.add('loop-in');
                // Where the OTHER voices start singing, marked faintly in their
                // own colours. The armed voice keeps the detailed start/end
                // pair; these let you read the whole scheme at a glance instead
                // of clicking through each voice to find out.
                const followers = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2)) - 1;
                for (let v = 1; v <= followers; v++) {
                    if (v === canonPickVoice) continue;
                    if (canonPhraseStart(v) !== i) continue;
                    const o = document.createElement('span');
                    o.className = 'trigger-badge trigger-badge-ghost';
                    o.textContent = 'V' + (v + 1);
                    o.title = `Voice ${v + 1} starts singing here`;
                    o.style.background = voiceUi(v).bg;
                    o.style.color = voiceUi(v).fg;
                    el.appendChild(o);
                }
            }
        });
    }
}

// Plain-language status for the Round and Canon sections, so a teacher can see
// what the current setup will actually do — and, for a round, whether the loop
// phrase marked at the Synchronize step is driving it or the fallback slider is.

// Human name for a presentation mode, for messages.
const MODE_NAMES: Record<string, string> = {
    conveyor: 'Conveyor', sheet: 'Follow the sheet', spotlight: 'Spotlight',
    phraseLine: 'Phrase line', nowNext: 'Now/Next', vertical: 'Vertical',
};

// Rounds and canons render voice rows only in the Conveyor presentation — every
// other mode returns before the multi-voice paths and silently plays one voice.
// Surface that where the feature is configured, instead of letting a teacher
// export a "round" that isn't one.
function roundCanonModeWarning(kind: 'round' | 'canon'): string | null {
    const mode = appState.styleConfig.presentationMode;
    if (mode === 'conveyor') return null;
    return `⚠️ <strong>The ${MODE_NAMES[mode] || mode} presentation plays a single voice</strong> — the ${kind} is set up but will not be shown. Switch “How the symbols are shown” to Conveyor to see and export it.`;
}

function updateRoundCanonStatus() {
    const cfg = appState.styleConfig;
    const syms = appState.symbols;

    const rs = dom.result.roundStatus as HTMLElement | null;
    const ra = dom.result.roundActions as HTMLElement | null;
    if (dom.result.roundPicker) (dom.result.roundPicker as HTMLElement).style.display = cfg.roundEnabled ? 'block' : 'none';
    if (dom.result.canonPicker) (dom.result.canonPicker as HTMLElement).style.display = cfg.canonEnabled ? 'block' : 'none';
    // The phrase pickers only appear once per-voice phrases are switched on.
    if (dom.result.styleCanonPhrases) (dom.result.styleCanonPhrases as HTMLInputElement).checked = !!cfg.canonPhrasesEnabled;
    if (dom.result.styleCanonUnison) (dom.result.styleCanonUnison as HTMLInputElement).checked = !!cfg.canonUnisonFinish;
    if (dom.result.canonPhraseBlock) (dom.result.canonPhraseBlock as HTMLElement).style.display = cfg.canonPhrasesEnabled ? 'block' : 'none';
    if (rs && ra) {
        rs.style.display = cfg.roundEnabled ? 'block' : 'none';
        ra.style.display = cfg.roundEnabled ? 'flex' : 'none';
        if (cfg.roundEnabled) {
            const warn = roundCanonModeWarning('round');
            if (warn) {
                rs.innerHTML = warn;
            } else if (hasRoundLoop()) {
                const r = appState.round;
                rs.innerHTML = `✅ Using your marked loop — tiles <strong>${r.start + 1} → ${r.end + 1}</strong>. Each voice enters <strong>${roundGapSeconds().toFixed(1)}s</strong> after the previous one, and finished voices repeat that phrase so the round ends together. (The timing slider below is ignored while a loop is marked.)`;
            } else {
                rs.innerHTML = `⚠️ <strong>No loop phrase marked yet.</strong> Voices will enter every ${roundGapSeconds().toFixed(1)}s (slider below) and simply hold their last note — they won't loop to a unison finish. Use “Mark / change the loop” to set the looping phrase on the Synchronize step.`;
            }
        }
    }

    const cs = dom.result.canonStatus as HTMLElement | null;
    const ca = dom.result.canonActions as HTMLElement | null;
    const previewEntry = dom.result.btnCanonPreviewEntry as HTMLButtonElement | null;
    if (previewEntry) {
        // The first voice that comes in (KD71: a voice with no entry is left out); none, and there is nothing to preview.
        const first = firstCanonFollower();
        const label = document.getElementById('canon-preview-entry-label');
        if (label) label.textContent = `Preview voice ${(first ?? 1) + 1} coming in`;
        previewEntry.title = `Jump the preview to just before voice ${(first ?? 1) + 1} comes in`;
        previewEntry.disabled = first === null;
    }
    if (cs && ca) {
        cs.style.display = cfg.canonEnabled ? 'block' : 'none';
        ca.style.display = cfg.canonEnabled ? 'flex' : 'none';
        const canonWarn = cfg.canonEnabled ? roundCanonModeWarning('canon') : null;
        if (canonWarn) {
            cs.innerHTML = canonWarn;
        } else if (cfg.canonEnabled && syms.length) {
            const voices = Math.max(2, Math.min(4, cfg.canonVoices || 2));
            const parts: string[] = [];
            for (let v = 1; v < voices; v++) {
                if (!canonHasEntry(v)) {
                    parts.push(`<strong>Voice ${v + 1} has no entry</strong>: choose Voice ${v + 1}, then tap its tile in “Comes in at”. Until then it is left out of the preview and the video`);
                    continue;
                }
                const tile = (cfg.canonEntries[v - 1] ?? 1) + 1;
                const at = canonEntryTime(v);
                const s = canonPhraseStart(v);
                const e = canonPhraseEnd(v);
                const openEnded = (cfg.canonEnds?.[v - 1] ?? -1) < 0;
                const sings = !canonPhrasesOn()
                    ? 'sings the whole line'
                    : openEnded
                        ? `sings from tile <strong>${s + 1}</strong> to the end`
                        : `sings tiles <strong>${s + 1} → ${e + 1}</strong>`;
                parts.push(`<strong>Voice ${v + 1}</strong> comes in at tile <strong>${tile}</strong> (~${at.toFixed(1)}s) and ${sings}`);
            }
            const tail = canonPhrasesOn()
                ? 'Entries are kept in singing order automatically; each voice\'s phrase is set separately.'
                : 'Entries are kept in singing order automatically. Turn on “Give each voice its own phrase” to choose what each one sings.';
            cs.innerHTML = `🎯 ${parts.join('. ')}. ${tail}`;
        }
    }

    // Spell out the ending: how many times each voice repeats the tail phrase,
    // and whether that actually lands them together. The count is derived from
    // the tile offsets, so showing it is the only way to know what you will get.
    const ls = dom.result.canonLoopStatus as HTMLElement | null;
    if (ls) {
        const loop = canonLoopBounds();
        ls.style.display = cfg.canonEnabled ? 'block' : 'none';
        if (!cfg.canonEnabled || !syms.length) { ls.innerHTML = ''; }
        else if (!loop) {
            ls.innerHTML = 'No ending loop set. Each voice will simply stop when it runs out of line, finishing one after another.';
        } else {
            const voices = Math.max(2, Math.min(4, cfg.canonVoices || 2));
            const singing = Array.from({ length: voices }, (_, v) => v).filter((v) => canonHasEntry(v)).length;
            const auto = !(cfg.canonLoopRepeats > 0);
            const bits: string[] = [];
            for (let v = 0; v < voices; v++) {
                if (!canonHasEntry(v)) continue;
                const r = canonLoopRepeatsFor(v);
                bits.push(`<strong>Voice ${v + 1}</strong> ${r === 0 ? 'does not repeat' : `sings it <strong>${r}&times;</strong>`}`);
            }
            const maxOff = canonMaxOffset();
            const exact = loop.len > 0 && maxOff % loop.len === 0;
            const finish = canonUnisonOn()
                // With the unison pass the offsets stop mattering: everyone waits
                // for the last voice, then sings the phrase together.
                ? (singing > 1
                    ? ` Then <strong>all ${singing} voices sing tiles ${loop.start + 1} → ${loop.end + 1} together</strong> and end in unison.`
                    : ` Then <strong>Voice 1 sings tiles ${loop.start + 1} → ${loop.end + 1}</strong> and ends.`)
                : (exact
                    ? ' — every voice runs out of music together, though each on its own tile. Turn on “Finish in unison” to bring them onto the same one.'
                    : ` — that is not a whole number of ${loop.len}-tile loops, so the finish will be within a tile or so. A ${maxOff}-tile loop would land it exactly, or turn on “Finish in unison”.`);
            ls.innerHTML = `⟲ Ending loop: tiles <strong>${loop.start + 1} → ${loop.end + 1}</strong> (${loop.len} tile${loop.len === 1 ? '' : 's'}). `
                + `${bits.join(', ')}. ${auto ? 'Worked out' : 'Set by you'} from the last voice being <strong>${maxOff}</strong> tile${maxOff === 1 ? '' : 's'} behind`
                + finish;
        }
    }
    // A canon's voices and its ending change how long the pictures run, and so how long a video will be.
    showVideoLength();
}

// The first following voice of the canon that comes in (1 is Voice 2), or null when none has an entry.
function firstCanonFollower(): number | null {
    const voices = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2));
    for (let v = 1; v < voices; v++) if (canonHasEntry(v)) return v;
    return null;
}

// Jump the preview to just before the first following voice comes in — with the
// count-in run-up included — so its entry can be checked without playing the
// whole song. Shared by the Round and Canon "preview entry" buttons.
function previewVoiceEntry(kind: 'round' | 'canon') {
    const cfg = appState.styleConfig;
    const syms = appState.symbols;
    if (!syms.length) return;
    const firstStart = syms[0].startTime || 0;
    let entry: number, preroll: number;
    if (kind === 'round') {
        const gap = roundGapSeconds();
        const loopStartTime = hasRoundLoop() ? (syms[appState.round.start].startTime || 0) : firstStart;
        entry = loopStartTime + gap;                       // when voice 2 starts singing
        preroll = cfg.roundCountdown ? gap : 1.2;          // when its band + count-in appear
    } else {
        const first = firstCanonFollower();
        if (first === null) return;   // no following voice comes in (KD71)
        entry = canonEntryTime(first);
        const beats = Math.max(1, Math.min(8, cfg.canonCountInBeats || 4));
        preroll = cfg.canonCountdown ? beats * avgTileDuration() : 1.2;
    }
    const t = Math.max(0, entry - preroll - 0.75);
    pausePreview();
    dom.sync.audio.currentTime = t;
    drawPreviewFrame(t);
    updatePreviewTransport();
    playPreview();
}

async function setupResultView() {
    dom.result.canvas.width = PREVIEW_SIZE.w; dom.result.canvas.height = PREVIEW_SIZE.h;
    dom.sync.audio.playbackRate = 1; // preview always plays at normal speed
    _bboxCache.clear(); // sheet-mode crop boxes recomputed for current tiles
    syncStyleControls();
    updatePlayButton();
    refreshFlatPictures();
    await showSongTiles();
    renderScaffoldControls();
    renderTriggerStrips();
    drawPreviewFrame(0);
    updatePreviewTransport();
    void refreshAlignment();
    // Duration may not be known until the audio metadata loads; refresh the
    // time readout / scrubber range once it is.
    dom.sync.audio.addEventListener('loadedmetadata', updatePreviewTransport, { once: true });
}

/**
 * The visual settings are one drop-down and the group chosen from it. The Style button opens the panel; the panel's
 * drop-down (its "face") names the group on show, and pressing the face brings back the list of the nine groups, which
 * steps the group aside while one is being chosen. See the CSS "Result: the settings are one drop-down".
 *
 * Each group is a <details> drawer, and the drawers' `open` flags stay the only record of the group on show, so the
 * loader, undo and redo, and the tests that open groups by flag, see what they always saw. `data-picking` on the panel
 * says the list is showing. The list is built here from the drawers' own rows, so a group's picture, name, note, "On"
 * mark and its hide-in-the-full-frame-modes mark are written once, in the markup.
 */
/**
 * Show only the settings the presentation mode uses: a group, or a single control, with `data-modes` is shown only in the
 * modes it lists (Round and Canon need the conveyor's lanes; the counts of tiles ahead and behind mean something only
 * where tiles ahead and behind are drawn). The drop-down's rows carry the same mark as their groups.
 *
 * A round or a canon that is switched on keeps its group, and its row, in every presentation. The others cannot draw
 * it, and its group is where that is said and where it is switched off: hidden, the warning was never seen (KD27).
 */
function applyModeOptions(mode: string) {
    const panel = dom.result.settingsPanel as HTMLElement | null;
    if (!panel) return;
    const c = appState.styleConfig;
    const inUse = [c.roundEnabled && 'drawer-round', c.canonEnabled && 'drawer-canon'];
    panel.querySelectorAll<HTMLElement>('[data-modes]').forEach((el) => {
        // The group this is: the drawer itself, or its row in the drop-down, an item holding the button that names it.
        const group = el.id || el.querySelector<HTMLElement>(':scope > .style-picker-opt')?.dataset.drawer || '';
        const on = (el.getAttribute('data-modes') || '').split(/\s+/).includes(mode) || inUse.includes(group);
        el.toggleAttribute('data-mode-off', !on);
    });
}

function styleDrawers(): HTMLDetailsElement[] {
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    return panel ? [...panel.querySelectorAll<HTMLDetailsElement>(':scope > details.drawer')] : [];
}

/** The groups on show: open, and not one the presentation mode hides (every mode but the conveyor hides six). */
function styleGroupsOnShow(): HTMLDetailsElement[] {
    return styleDrawers().filter((drawer) => drawer.open && !drawer.hasAttribute('data-mode-off'));
}

/** The groups on show when the drop-down was last brought in step (a `toggle` event that comes after is not news). */
let styleShownAtSync = new Set<string>();

/**
 * Bring the drop-down in step with the drawers: the face, the row marked as chosen, and the list. Called when a group
 * is chosen, when a drawer's `open` flag changes, and when the presentation mode changes what is on offer.
 */
function syncStylePicker() {
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    const face = document.getElementById('style-picker-btn');
    const list = document.getElementById('style-picker-list');
    if (!panel || !face || !list) return;
    const onShow = styleGroupsOnShow();
    styleShownAtSync = new Set(onShow.map((drawer) => drawer.id));
    // With nothing on show (the shut start, or the group went with a change of mode) the list is all there is to show.
    if (!onShow.length) panel.setAttribute('data-picking', '');
    face.setAttribute('aria-expanded', String(panel.hasAttribute('data-picking')));
    const chosen = onShow.length === 1 ? list.querySelector(`.style-picker-opt[data-drawer="${onShow[0].id}"]`) : null;
    list.querySelectorAll('.style-picker-opt').forEach((opt) => {
        if (opt === chosen) opt.setAttribute('aria-current', 'true'); else opt.removeAttribute('aria-current');
    });
    // Several on show happens only when something opens groups by flag (the tests do): say so rather than name one.
    const name = chosen?.querySelector('.sp-name')?.textContent || (onShow.length > 1 ? 'Several settings' : 'Choose a setting');
    const faceName = face.querySelector('.sp-name');
    const faceNote = face.querySelector('.sp-note');
    const faceIcon = face.querySelector('svg use');
    if (faceName) faceName.textContent = name;
    if (faceNote) faceNote.textContent = chosen?.querySelector('.sp-note')?.textContent || '';
    if (faceIcon) faceIcon.setAttribute('href', chosen?.querySelector('svg use')?.getAttribute('href') || '#pi-palette');
}

/** Show one group, under the face, and nothing else. */
function chooseStyleGroup(id: string) {
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    if (!panel) return;
    styleDrawers().forEach((drawer) => { drawer.open = drawer.id === id; });
    panel.removeAttribute('data-picking');
    syncStylePicker();
    // The face keeps the focus, so the next Tab goes into the group's own controls.
    document.getElementById('style-picker-btn')?.focus();
}

/** Build the list from the drawers' rows and wire the face, the rows, Escape and the drawers' own changes. */
function setupStylePicker() {
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    const face = document.getElementById('style-picker-btn');
    const list = document.getElementById('style-picker-list');
    if (!panel || !face || !list) return;
    for (const drawer of styleDrawers()) {
        const row = drawer.querySelector(':scope > summary');
        const title = row?.querySelector('h4');
        if (!row || !title) continue;
        // The row is not shown, so the heading in it is what names the group for a screen reader.
        if (!title.id) title.id = `${drawer.id}-title`;
        drawer.setAttribute('aria-labelledby', title.id);
        const name = [...title.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('').trim();
        const note = title.querySelector('.section-note')?.textContent?.trim() || '';
        const item = document.createElement('li');
        // A group is offered only in the modes that use it (data-modes), the same hiding as the drawer's own.
        const modes = drawer.getAttribute('data-modes');
        if (modes !== null) item.setAttribute('data-modes', modes);
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'style-picker-opt';
        opt.dataset.drawer = drawer.id;
        const icon = row.querySelector('svg.pi');
        if (icon) opt.append(icon.cloneNode(true));
        const text = document.createElement('span');
        text.className = 'sp-text';
        const nameEl = document.createElement('span');
        nameEl.className = 'sp-name';
        nameEl.textContent = name;
        const noteEl = document.createElement('span');
        noteEl.className = 'sp-note';
        noteEl.textContent = note;
        text.append(nameEl, ' ', noteEl);   // the space keeps the name and the note apart for a screen reader
        opt.append(text);
        // A group that has something to switch on carries an "On" mark in its row; the list shows it when it is on.
        if (row.querySelector('.drawer-state')) {
            const on = document.createElement('span');
            on.className = 'drawer-state';
            on.textContent = 'On';
            opt.append(on);
        }
        item.append(opt);
        list.append(item);
    }
    list.addEventListener('click', (e) => {
        const opt = (e.target as Element).closest<HTMLElement>('.style-picker-opt');
        if (opt?.dataset.drawer) chooseStyleGroup(opt.dataset.drawer);
    });
    // The face brings the list back, or folds it away again; with nothing chosen the list is all there is, so it stays.
    face.addEventListener('click', () => {
        if (!panel.hasAttribute('data-picking')) panel.setAttribute('data-picking', '');
        else if (styleGroupsOnShow().length) panel.removeAttribute('data-picking');
        syncStylePicker();
    });
    const fold = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !panel.hasAttribute('data-picking') || !styleGroupsOnShow().length) return;
        e.preventDefault();
        e.stopPropagation();
        panel.removeAttribute('data-picking');
        syncStylePicker();
        face.focus();
    };
    face.addEventListener('keydown', fold);
    list.addEventListener('keydown', fold);
    // A group opened or shut any other way (a test, undo, a script) is on show or gone: the list follows. `toggle` does
    // not bubble, so this listens on the way down.
    panel.addEventListener('toggle', (e) => {
        const drawer = e.target;
        if (!(drawer instanceof HTMLDetailsElement) || !drawer.matches('.drawer')) return;
        // The event comes a moment after the change. A group this drop-down showed itself was brought in step then, and
        // the list may have been brought back since (Enter pressed again at once): only a group opened some other way
        // folds the list.
        if (drawer.open && !styleShownAtSync.has(drawer.id)) panel.removeAttribute('data-picking');
        syncStylePicker();
    }, true);
    syncStylePicker();
}

/**
 * The settings start tucked away at every width: a long panel would bury the video and the action bar on a phone, and
 * open on a wide window it showed every group at once, which is all or nothing. The 🎨 Style button opens the panel as
 * the drop-down's list of groups; choosing one shows it underneath (setupStylePicker).
 *
 * Only when the Result view is entered (showView). Undo, redo and putting the pictures back set the view up again
 * (refreshActiveView), and the group a person is working in must stay as it is when they do.
 */
function shutResultSettings() {
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    if (!panel) return;
    panel.open = false;
    styleDrawers().forEach((drawer) => { drawer.open = false; });
    panel.setAttribute('data-picking', '');
    if (dom.result.btnToggleSettings) {
        dom.result.btnToggleSettings.classList.toggle('is-active', false);
        dom.result.btnToggleSettings.setAttribute('aria-expanded', 'false');
    }
    syncStylePicker();
}
/**
 * Whether the player has a song. The one chosen in the Upload view reaches it when
 * a project is made or opened; a project opened with none held has nothing to play
 * (and no clock for the preview to follow).
 */
function previewHasSong(): boolean {
    return !!dom.sync.audio.getAttribute('src');
}

/** Play is offered only when there is a song to play. */
function updatePlayButton() {
    const button = dom.result.btnPlay as HTMLButtonElement | null;
    if (!button) return;
    const song = previewHasSong();
    button.disabled = !song;
    button.title = song ? 'Play' : 'No song was chosen before this project was opened, so there is nothing to play.';
}

function playPreview() {
    if (appState.preview.isPlaying || !previewHasSong()) return;
    appState.preview.isPlaying = true;
    // play() reports a failure by rejecting. Being paused (or given another song)
    // before it starts is not a failure; anything else, such as a song the browser
    // cannot decode, means nothing is playing, so the preview must not say it is.
    dom.sync.audio.play().catch((err: unknown) => {
        if ((err as { name?: string } | null)?.name === 'AbortError') return;
        console.warn('The song could not be played:', err);
        appState.preview.isPlaying = false;
        cancelAnimationFrame(appState.preview.animationId);
    });
    appState.preview.animationId = requestAnimationFrame(animatePreviewFrame);
}
function pausePreview() {
    appState.preview.isPlaying = false;
    dom.sync.audio.pause();
    cancelAnimationFrame(appState.preview.animationId);
}
function rewindPreview() {
    pausePreview(); dom.sync.audio.currentTime = 0; drawPreviewFrame(0);
    updatePreviewTransport();
}
function animatePreviewFrame() {
    if (!appState.preview.isPlaying) return;
    const t = dom.sync.audio.currentTime;
    drawPreviewFrame(t);
    updatePreviewTransport();
    appState.preview.animationId = requestAnimationFrame(animatePreviewFrame);
}
function fmtClock(s: number): string {
    if (!isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
}
// Keep the transport scrubber position and the time readout in step with the
// preview's current position.
function updatePreviewTransport() {
    const cur = dom.sync.audio.currentTime || 0;
    const dur = dom.sync.audio.duration || 0;
    if (dom.result.scrubber) {
        dom.result.scrubber.value = String(dur > 0 ? Math.round((cur / dur) * 1000) : 0);
    }
    if (dom.result.timeLabel) {
        dom.result.timeLabel.textContent = `${fmtClock(cur)} / ${fmtClock(dur)}`;
    }
}
// Every hard-coded pixel size in the render path is authored against a 360px-tall
// frame. Multiplying them by this keeps the composition identical at any export
// resolution — only the pixel count changes, not the layout. The on-screen
// preview stays 360 tall, so k is 1 there and nothing about it moves.
function frameScale(ctx: CanvasRenderingContext2D): number {
    return (ctx.canvas.height || 360) / 360;
}

/**
 * Where the active tile sits, as a fraction of frame width — left of centre
 * rather than dead centre. Reading runs left to right, and what's coming next
 * matters more to a singer than what's already been sung, so the conveyor
 * should give the "next" side more room than the "previous" side, not split
 * the frame evenly between them.
 *
 * The number itself came from measuring, not guessing: with the default
 * spacing and tile counts (1 previous, 2 next), centring the active tile
 * already left the frame full — the FIRST next tile's right edge sat at
 * x=601 of 640, so the SECOND next tile (spacing*2 further out) was already
 * being drawn entirely off-canvas even before anything moved. There was no
 * anchor position that fit "1 previous + 2 next, all fully visible" without
 * also tightening the default spacing (200 -> 150, below). With that done,
 * 0.355..0.423 of the frame width is the exact range where the leftmost
 * pixel of the previous tile and the rightmost pixel of the second next tile
 * both land inside the canvas; 0.39 sits in the middle of it, leaving a
 * comfortable ~20px margin on both edges (at 640x360) rather than touching
 * either one. Scales correctly at any export size because it's a fraction of
 * frame width, not a fixed pixel offset.
 */
const CONVEYOR_ANCHOR = 0.39;

// Shared accent for the conveyor's optional cues (active card/ring, duration
// fill, beat pulse) — the app's own brand indigo, matching the primary button
// colour, so a cue reads as "this app" rather than an arbitrary new colour.
const CONVEYOR_ACCENT = '#4f46e5';

// The preview canvas stays small — it only has to be legible on this page. The
// EXPORT is what ends up on a classroom whiteboard, so it renders at a real
// resolution. Every drawn size is multiplied by frameScale, so the composition
// at 720p and 1080p is identical to the preview, just with more pixels.
const PREVIEW_SIZE = { w: 640, h: 360 };
const EXPORT_SIZES: Record<string, { w: number; h: number; label: string }> = {
    '720':  { w: 1280, h: 720,  label: '720p' },
    '1080': { w: 1920, h: 1080, label: '1080p' },
};
function exportSize() {
    return EXPORT_SIZES[appState.styleConfig.exportRes] || EXPORT_SIZES['720'];
}

// Swap the result canvas up to the export resolution for the duration of a
// render, then put it back. Safe to do to the on-screen canvas because the
// rendering overlay covers the page while a render is running. captureStream
// must be taken AFTER this, so the track is created at the right size.
function beginHiResRender(): { w: number; h: number } {
    const size = exportSize();
    dom.result.canvas.width = size.w;
    dom.result.canvas.height = size.h;
    return size;
}
function endHiResRender() {
    dom.result.canvas.width = PREVIEW_SIZE.w;
    dom.result.canvas.height = PREVIEW_SIZE.h;
    drawPreviewFrame(dom.sync.audio.currentTime || 0);
}

function drawPreviewFrame(rawTime: number) {
    const ctx = dom.result.canvas.getContext('2d');
    const w = dom.result.canvas.width;
    const h = dom.result.canvas.height;
    const k = frameScale(ctx);
    const cfg = appState.styleConfig;
    // Reduce animation, decided once for the frame (an export decides it once for the whole video).
    const calm = reduceAnimation();
    
    // Apply Latency (Global Correction)
    const time = Math.max(0, rawTime + appState.interaction.latencyOffset);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(0, 0, w, h);

    // Title Card / Intro Logic
    const firstStart = appState.symbols.length > 0 ? appState.symbols[0].startTime : 0;

    // Full-frame presentation modes — alternatives to the conveyor that own the
    // whole picture themselves, the same way Follow-the-sheet always has.
    if (cfg.presentationMode !== 'conveyor' && appState.symbols.length > 0) {
        switch (cfg.presentationMode) {
            case 'sheet': drawSheetFrame(ctx, w, h, time); return;
            case 'spotlight': drawSpotlightFrame(ctx, w, h, time, firstStart); return;
            case 'phraseLine': drawPhraseLineFrame(ctx, w, h, time, firstStart); return;
            case 'nowNext': drawNowNextFrame(ctx, w, h, time, firstStart); return;
            case 'vertical': drawVerticalConveyorFrame(ctx, w, h, time, firstStart); return;
            case 'lanes': case 'lanesGrid':
                if (drawLanesFrame(ctx, w, h, time, cfg.presentationMode)) return;
                // Where the lanes cannot be shown, the board is shown as shownMode says: a tune written on the stave as
                // its sheet, any other board on the conveyor.
                if (isStaveBoard()) { drawSheetFrame(ctx, w, h, time); return; }
                break;
        }
    }

    // Canon: each following voice is fired at its own chosen point and sings the
    // identical full line once — the same melody, just slightly later, like a
    // cannonball out of the cannon. Rows appear as each voice comes in.
    if (cfg.canonEnabled && appState.symbols.length > 0) {
        const maxVoices = Math.max(2, Math.min(4, cfg.canonVoices || 2));
        const beats = Math.max(1, Math.min(8, cfg.canonCountInBeats || 4));
        // How early a voice's row appears: a count-in run-up, else a short slide-in.
        const preroll = cfg.canonCountdown ? beats * avgTileDuration() : 1.2;
        // Reveal bands up to the highest voice that has appeared, so the layout
        // stays contiguous even if entry points are set out of order. A voice with
        // no entry (KD71) has no band.
        let maxAppeared = 0;
        for (let v = 1; v < maxVoices; v++) {
            if (canonHasEntry(v) && time >= canonEntryTime(v) - preroll) maxAppeared = v;
        }
        if (maxAppeared >= 1) {
            const lanes: number[] = [];
            for (let v = 0; v <= maxAppeared; v++) if (canonHasEntry(v)) lanes.push(v);
            drawCanonFrame(ctx, w, h, time, firstStart, lanes, preroll);
            return;
        }
        // With no following voice in, the leader still sings its ending after its line (its repeats of the loop, or the
        // unison pass): its own lane shows the loop, where the conveyor would hold the last tile (KD86).
        const leaderLineEnd = canonPhraseEndTime(0);
        if (time >= leaderLineEnd && canonVoiceEndTime(0) > leaderLineEnd) {
            drawCanonFrame(ctx, w, h, time, firstStart, [0], preroll);
            return;
        }
        // else: no follower is in yet → fall through to the single conveyor.
    }

    // Musical round: the extra voice rows only appear once the round actually
    // kicks in (from the marked loop point) — before that it's a single voice.
    if (cfg.roundEnabled && appState.symbols.length > 0) {
        const gap = roundGapSeconds();
        const loopStartTime = hasRoundLoop() ? (appState.symbols[appState.round.start].startTime || 0) : firstStart;
        const maxVoices = Math.max(2, Math.min(3, cfg.roundVoices || 2));
        // With the count-in on, the row appears a full loop early so the beats
        // can be counted across it at the song's pace; otherwise a short slide-in.
        const PREROLL = cfg.roundCountdown ? gap : 1.2;
        let active = 1;
        for (let v = 1; v < maxVoices; v++) {
            if (time >= loopStartTime + v * gap - PREROLL) active++;
        }
        if (active >= 2) {
            drawRoundFrame(ctx, w, h, time, firstStart, active, gap, loopStartTime);
            return;
        }
        // else: round not active yet → fall through to the single conveyor.
    }

    if (appState.songTitle && time < firstStart) {
        // Draw Title Card
        ctx.save();
        // Fade out in last 1 second before first symbol (under Reduce animation it stays, then cuts to the first tile)
        const timeUntilStart = firstStart - time;
        let opacity = 1;
        if (!calm && timeUntilStart < 1.0) opacity = timeUntilStart; 
        
        ctx.globalAlpha = Math.max(0, opacity);
        note('title');
        ctx.fillStyle = '#333';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Title
        ctx.font = `bold ${36 * k}px sans-serif`;
        ctx.fillText(appState.songTitle, w/2, h/2 - 20 * k);
        
        // Subtitle/Hint
        ctx.font = `${20 * k}px sans-serif`;
        ctx.fillStyle = '#666';
        ctx.fillText("Get Ready...", w/2, h/2 + 30 * k);
        
        ctx.restore();
    }

    // Logic to determine active index based on start/end times
    let activeIndex = activeIndexAt(time);

    const scaffoldLevel = currentScaffoldLevel();
    const drawSym = (idx: number, cx: number, scale: number, opacity: number, active: boolean = false) => {
        const img = tileImage(idx);
        if (!img) return;
        const sym = appState.symbols[idx];
        note(`tile ${idx}${active ? ' now' : ''}`);
        const baseSize = 220 * k;

        // Beat pulse: a brief pop on the active tile that decays over the first
        // 150ms of its window, so a change reads as a beat rather than a plain
        // swap. Active-tile-only, and skipped under Reduce animation — the tile
        // just holds its normal size instead of animating.
        let pop = 1;
        if (active && cfg.beatPulse && !calm && sym) {
            const elapsed = time - (sym.startTime || 0);
            if (elapsed >= 0 && elapsed < 0.15) pop = 1 + 0.12 * (1 - elapsed / 0.15);
        }
        const size = baseSize * scale * pop;

        ctx.save();
        ctx.globalAlpha = opacity;

        const ratio = Math.min(size/img.width, size/img.height);
        const dw = img.width * ratio, dh = img.height * ratio;
        const dx = cx - dw/2, dy = (h/2) - dh/2;

        // Active card and ring: a coloured card behind the tile and a ring
        // around it, so "which one is now" isn't signalled by size alone —
        // matters at a distance and for low vision, and gives a scaffold-masked
        // tile somewhere to sit instead of vanishing into the background. Drawn
        // in its own save/restore so it never inherits the tile's drop shadow.
        if (active && cfg.activeCard) {
            const pad = 12 * k;
            ctx.save();
            ctx.globalAlpha = opacity * 0.22;
            ctx.fillStyle = CONVEYOR_ACCENT;
            roundRect(ctx, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2, 14 * k);
            ctx.fill();
            ctx.globalAlpha = opacity;
            ctx.strokeStyle = CONVEYOR_ACCENT;
            ctx.lineWidth = 3 * k;
            roundRect(ctx, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2, 14 * k);
            ctx.stroke();
            ctx.restore();
        }

        ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 5 * k;
        // Staged scaffold removal: cover the content, keep the footprint/fade.
        drawTilePicture(ctx, idx, img, dx, dy, dw, dh, scaffoldLevel);

        // Duration fill: a translucent wash rises up over the active tile as its
        // recorded window elapses — the video shows how long to hold it, not
        // just which one, free from timings already recorded. A wash rather
        // than an opaque wipe so the symbol stays legible underneath.
        if (active && cfg.durationFill && sym && (sym.endTime || 0) > (sym.startTime || 0)) {
            const frac = fillFraction(sym, time, calm);
            note(`fill ${idx} ${fillStep(sym, time)}`);
            if (frac > 0) {
                ctx.save();
                ctx.beginPath(); ctx.rect(dx, dy, dw, dh); ctx.clip();
                ctx.globalAlpha = opacity * 0.32;
                ctx.fillStyle = CONVEYOR_ACCENT;
                ctx.fillRect(dx, dy + dh * (1 - frac), dw, dh * frac);
                ctx.restore();
            }
        }

        // Beat pulse's other half: a small marker that hops up and back down
        // above the tile across the same window as the pop — a rhythm cue for
        // a class that cannot yet read the timing off the words.
        if (active && cfg.beatPulse && !calm && sym) {
            const elapsed = time - (sym.startTime || 0);
            if (elapsed >= 0 && elapsed < 0.3) {
                const hop = Math.sin((elapsed / 0.3) * Math.PI);
                ctx.save();
                ctx.globalAlpha = opacity;
                ctx.fillStyle = CONVEYOR_ACCENT;
                ctx.beginPath();
                ctx.arc(cx, dy - 14 * k - hop * 16 * k, 5 * k, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        ctx.restore();
    };

    // Off-centre, not w/2 — see CONVEYOR_ANCHOR for why.
    const cx = w * CONVEYOR_ANCHOR;
    // Draw Next
    if (activeIndex !== -1 || time < firstStart) {
        const start = activeIndex === -1 ? 0 : activeIndex;
        
        // Only draw next if NOT in deep intro (optional, but requested behavior is standard conveyor)
        // If we want title card to be alone, we can fade these in too.
        // Let's fade them in same rate as title fades out.
        let introFadeIn = 1.0;
        if (time < firstStart) {
            const timeUntilStart = firstStart - time;
            if (calm || timeUntilStart > 1.0) introFadeIn = 0; // Hidden until last second (until the first tile, under Reduce animation)
            else introFadeIn = 1.0 - timeUntilStart; // Fade in
        }

        for (let i = cfg.nextCount; i >= 1; i--) {
            if (start + i < appState.symbols.length) {
                const s = cfg.nextScale * Math.pow(0.9, i-1);
                const o = cfg.nextOpacity * Math.pow(0.8, i-1) * introFadeIn;
                drawSym(start+i, cx + (i * cfg.spacing * k), s, o);
            }
        }
        
        // Draw Active
        if (activeIndex !== -1) {
            drawSym(activeIndex, cx, cfg.activeScale, 1.0, true);
            
            // Draw Musical Direction (New)
            const sym = appState.symbols[activeIndex];
            if (sym.direction) {
                ctx.save();
                ctx.font = `italic ${20 * k}px Georgia, serif`;
                ctx.fillStyle = '#444';
                ctx.textAlign = 'center';
                ctx.fillText(sym.direction, cx, h - 30 * k);
                ctx.restore();
            }

        } else if (introFadeIn > 0 && appState.symbols.length > 0) {
             // Fade in first symbol as title fades out
             drawSym(0, cx, cfg.activeScale, introFadeIn, true);
        }
        
        // Draw Prev (already-played tiles scrolling past the main tile)
        // Mirrors the Next conveyor: user-configurable count/scale/opacity,
        // and respects the Spacing slider (was a single hardcoded tile).
        for (let i = 1; i <= cfg.prevCount; i++) {
            if (activeIndex - i >= 0) {
                const s = cfg.prevScale * Math.pow(0.9, i-1);
                const o = cfg.prevOpacity * Math.pow(0.8, i-1);
                drawSym(activeIndex - i, cx - (i * cfg.spacing * k), s, o);
            }
        }
    }
}

// Which tile is active at a given time (shared by preview & round voices).
function activeIndexAt(time: number): number {
    const syms = appState.symbols;
    let idx = syms.findIndex(s => time >= (s.startTime || 0) && time < (s.endTime || 99999));
    if (idx === -1 && syms.length > 0 && time > (syms[syms.length - 1].startTime || 0)) {
        idx = syms.length - 1; // hold on last tile past the end
    }
    return idx;
}

// Bounding box (in page pixels) of all tiles on a page, padded a little. Used
// by "follow the sheet" mode to crop away header/footer logos and margins so
// only the symbol content is shown and scrolled.
const _bboxCache = new Map<number, { x: number; y: number; w: number; h: number }>();
function pageContentBox(pageIdx: number) {
    const cached = _bboxCache.get(pageIdx);
    if (cached) return cached;
    const page = appState.pages[pageIdx];
    if (!page || page.symbols.length === 0) {
        const full = { x: 0, y: 0, w: page?.width || 1, h: page?.height || 1 };
        return full;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    page.symbols.forEach(s => {
        minX = Math.min(minX, s.x); minY = Math.min(minY, s.y);
        maxX = Math.max(maxX, s.x + s.width); maxY = Math.max(maxY, s.y + s.height);
    });
    const padX = page.width * 0.03;
    const padY = page.height * 0.02;
    const box = {
        x: Math.max(0, minX - padX),
        y: Math.max(0, minY - padY),
        w: Math.min(page.width, maxX + padX) - Math.max(0, minX - padX),
        h: Math.min(page.height, maxY + padY) - Math.max(0, minY - padY),
    };
    _bboxCache.set(pageIdx, box);
    return box;
}

// ---- Full-frame presentation modes (Spotlight, Phrase line, Now/Next, Vertical) --
//
// Four alternatives to the conveyor, each showing the tiles a different way but
// sharing one drawing primitive and one intro-fade curve so they read as
// variations on the same app rather than four disconnected demos.

/**
 * During an export, the video's Reduce animation, resolved once at its start, so a whole video is either calm or not
 * (null when nothing is being exported).
 */
let exportReduce: boolean | null = null;
/**
 * Whether the video being drawn reduces its animation: its own choice (styleConfig.reduceAnimation), else this device's
 * setting (src/ui/reduce-animation.ts). With it on, nothing grows, slides, fades or glides: a frame changes only at a
 * tile change, a count-in beat or a duration-fill step.
 */
function reduceAnimation(): boolean {
    return exportReduce ?? resolveReduce(appState.styleConfig.reduceAnimation, reduceOnDevice());
}
/**
 * Test instrumentation: while a test holds a list here, each frame notes the discrete things it draws (which tiles,
 * which count-in numbers, which duration-fill steps, a title card). Under Reduce animation two frames with the same
 * notes must be the same picture; that is how the test proves nothing moves between tile changes, beats and steps.
 */
let frameNotes: string[] | null = null;
const note = (s: string) => { if (frameNotes) frameNotes.push(s); };
/** The duration-fill step a time falls in (thirds of a second into the tile's window), as the notes name it. */
const fillStep = (sym: SymbolTile, time: number) => Math.floor((time - (sym.startTime || 0)) * FILL_STEPS_PER_SECOND + 1e-9);

/** How the page itself scrolls when a button moves it: at once under this device's Reduce animation, else smoothly. */
const pageScroll = (): ScrollBehavior => (reduceOnDevice() ? 'auto' : 'smooth');
/** Show this device's Reduce animation on the page: the Motion button's state, and the page's own calm (the reduced-motion class). */
function showReduceAnimation(): void {
    const on = reduceOnDevice();
    document.body.classList.toggle('reduced-motion', on);
    dom.global?.btnToggleMotion?.setAttribute('aria-pressed', String(on));
}
/** Under Reduce animation the Duration fill moves in steps of a third of a second: at most three changes a second. */
const FILL_STEPS_PER_SECOND = 3;
/** How far through its window a tile is, for the Duration fill (0 to 1): smoothly, or in steps under Reduce animation. */
function fillFraction(sym: SymbolTile, time: number, calm: boolean): number {
    const start = sym.startTime || 0;
    const dur = (sym.endTime || 0) - start;
    if (dur <= 0) return 0;
    const elapsed = time - start;
    const shown = calm ? Math.floor(elapsed * FILL_STEPS_PER_SECOND + 1e-9) / FILL_STEPS_PER_SECOND : elapsed;
    return Math.max(0, Math.min(1, shown / dur));
}

// Same fade every conveyor-family mode uses for the moment before the song
// starts: hidden until the last second, then rising to full opacity right as
// the first tile begins. Shared so "how the video opens" feels consistent
// across modes even though what it opens ONTO differs. Under Reduce animation
// it is a cut: nothing until the first tile, then the first tile.
function introFadeAt(time: number, firstStart: number): number {
    if (time >= firstStart) return 1;
    if (reduceAnimation()) return 0;
    const timeUntilStart = firstStart - time;
    return timeUntilStart > 1.0 ? 0 : 1.0 - timeUntilStart;
}

/** The Beat pulse's pop: a little bigger for the first 150 ms of a tile's window, if Beat pulse is on (and animation is not reduced). The same in every presentation mode. */
function beatPop(sym: SymbolTile, time: number): number {
    if (!appState.styleConfig.beatPulse) return 1;
    if (reduceAnimation()) return 1;
    const elapsed = time - (sym.startTime || 0);
    return elapsed >= 0 && elapsed < 0.15 ? 1 + 0.12 * (1 - elapsed / 0.15) : 1;
}

/** The Extra cues on the tile being sung, as the conveyor draws them: Duration fill (a wash rising over its window) and the Beat pulse's hopping marker. */
function drawTileCues(ctx: CanvasRenderingContext2D, sym: SymbolTile, time: number, cx: number, dx: number, dy: number, dw: number, dh: number, opacity: number, k: number) {
    const cfg = appState.styleConfig;
    const calm = reduceAnimation();
    if (cfg.durationFill && (sym.endTime || 0) > (sym.startTime || 0)) {
        const frac = fillFraction(sym, time, calm);
        note(`fill ${appState.symbols.indexOf(sym)} ${fillStep(sym, time)}`);
        if (frac > 0) {
            ctx.save();
            ctx.shadowColor = 'transparent';
            ctx.beginPath(); ctx.rect(dx, dy, dw, dh); ctx.clip();
            ctx.globalAlpha = opacity * 0.32;
            ctx.fillStyle = CONVEYOR_ACCENT;
            ctx.fillRect(dx, dy + dh * (1 - frac), dw, dh * frac);
            ctx.restore();
        }
    }
    if (cfg.beatPulse && !calm) {
        const elapsed = time - (sym.startTime || 0);
        if (elapsed >= 0 && elapsed < 0.3) {
            const hop = Math.sin((elapsed / 0.3) * Math.PI);
            ctx.save();
            ctx.shadowColor = 'transparent';
            ctx.globalAlpha = opacity;
            ctx.fillStyle = CONVEYOR_ACCENT;
            ctx.beginPath();
            ctx.arc(cx, dy - 14 * k - hop * 16 * k, 5 * k, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }
}

/**
 * The Main, Next and Previous tile settings as factors of each full-frame mode's own look: 1 at the settings' defaults,
 * so a mode looks as it always has until the person moves a slider. Sizes and fades of the tiles around the one being
 * sung scale with their group's setting; the counts are the settings themselves.
 */
function modeLook() {
    const c = appState.styleConfig;
    return {
        main: (c.activeScale ?? 1.1) / 1.1,
        nextSize: (c.nextScale ?? 0.7) / 0.7, nextFade: (c.nextOpacity ?? 0.7) / 0.7, nextCount: c.nextCount ?? 2,
        prevSize: (c.prevScale ?? 0.7) / 0.7, prevFade: (c.prevOpacity ?? 0.4) / 0.4, prevCount: c.prevCount ?? 1,
    };
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// One image, centred at (cx,cy), at most `size` px on its long side, with the
// same card-and-ring treatment the conveyor's "Active card and ring" option
// uses — so a ring always means the same thing everywhere in the app, not a
// different visual language per mode.
function drawModeTile(
    ctx: CanvasRenderingContext2D, idx: number, cx: number, cy: number,
    maxW: number, maxH: number, opacity: number, ring: boolean, scaffoldLevel: number, k: number,
    /** The frame's time: given for the tile being sung, so the Extra cues the person chose (Duration fill, Beat pulse) are drawn on it, as on the conveyor. */
    cueTime?: number,
) {
    const img = tileImage(idx);
    if (!img || opacity <= 0) return;
    note(`tile ${idx}${ring ? ' now' : ''}`);
    const cueSym = cueTime !== undefined ? appState.symbols[idx] : undefined;
    const pop = cueSym ? beatPop(cueSym, cueTime!) : 1;
    if (pop !== 1) { maxW *= pop; maxH *= pop; }
    const sym = appState.symbols[idx];
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    const dw = img.width * ratio, dh = img.height * ratio;
    const dx = cx - dw / 2, dy = cy - dh / 2;

    ctx.save();
    ctx.globalAlpha = opacity;
    if (ring) {
        const pad = 12 * k;
        ctx.save();
        ctx.globalAlpha = opacity * 0.22;
        ctx.fillStyle = CONVEYOR_ACCENT;
        roundRect(ctx, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2, 14 * k);
        ctx.fill();
        ctx.globalAlpha = opacity;
        ctx.strokeStyle = CONVEYOR_ACCENT;
        ctx.lineWidth = 3 * k;
        roundRect(ctx, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2, 14 * k);
        ctx.stroke();
        ctx.restore();
    }
    ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 5 * k;
    drawTilePicture(ctx, idx, img, dx, dy, dw, dh, scaffoldLevel);
    if (cueSym) drawTileCues(ctx, cueSym, cueTime!, cx, dx, dy, dw, dh, opacity, k);
    ctx.restore();
}

// The active tile, or the intro fade-in of tile 0 before the song starts, or
// nothing. Every mode below starts with this same three-way branch — factored
// out so each mode's own function is just its own layout.
function activeOrIntro(time: number, firstStart: number): { idx: number; opacity: number } | null {
    const idx = activeIndexAt(time);
    if (idx !== -1) return { idx, opacity: 1 };
    if (appState.symbols.length === 0) return null;
    const opacity = introFadeAt(time, firstStart);
    return opacity > 0 ? { idx: 0, opacity } : null;
}

// Spotlight: one symbol, as large as the frame allows, nothing else on screen.
// For learners who cannot filter out neighbouring tiles, or who need the
// largest possible image — the cheapest mode to build and probably the most
// useful for a child who finds the conveyor busy.
function drawSpotlightFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number) {
    const cur = activeOrIntro(time, firstStart);
    if (!cur) return;
    const k = frameScale(ctx);
    // Bound width and height independently, not by a single square side — on
    // a 16:9 frame a symbol whose own aspect ratio is wide should be able to
    // use most of the frame's width rather than being capped by its height.
    const look = modeLook();
    drawModeTile(ctx, cur.idx, w / 2, h / 2, Math.min(w * 0.95, w * 0.82 * look.main), Math.min(h * 0.95, h * 0.86 * look.main), cur.opacity, true, currentScaffoldLevel(), k, time);
}

// Group the flat symbol list into "lines": maximal runs of consecutive
// reading-order steps sitting on the same physical row of the same page — the
// shape a real songboard actually reads in, not just a rolling window. A step
// starts a new line whenever the page changes or its own y jumps by more than
// half a tile's height from the line's current row. Source tile x/y/height are
// already carried onto the flat entries (buildFlatSymbolFor spreads them),
// so this needs no extra data.
function computePhraseLines(): number[][] {
    const syms = appState.symbols;
    const lines: number[][] = [];
    let cur: number[] = [];
    let curPage = -1, curY = -1, curH = 0;
    for (let i = 0; i < syms.length; i++) {
        const s = syms[i];
        const page = s.pageIndex ?? 0;
        const y = s.y ?? 0, symH = s.height || 1;
        const sameRow = cur.length > 0 && page === curPage && Math.abs(y - curY) < curH * 0.5;
        if (!sameRow) { if (cur.length) lines.push(cur); cur = []; curPage = page; curY = y; curH = symH; }
        cur.push(i);
    }
    if (cur.length) lines.push(cur);
    return lines;
}

// Phrase line: the current physical row of the songboard laid out as a row,
// read left to right, each symbol lighting as it's sung, then the line slides
// away and the next arrives. Shows the shape of a phrase rather than a rolling
// window — how a songboard actually reads.
function drawPhraseLineFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number) {
    const cur = activeOrIntro(time, firstStart);
    if (!cur) return;
    const k = frameScale(ctx);
    const scaffoldLevel = currentScaffoldLevel();
    const lines = computePhraseLines();
    const line = lines.find(l => l.includes(cur.idx)) || lines[0] || [cur.idx];

    // Slide the whole line in from the right the moment it becomes current.
    // Skipped under Reduce animation — the line simply appears in place.
    const lineStartTime = appState.symbols[line[0]]?.startTime || 0;
    const sinceLineStart = Math.max(0, time - lineStartTime);
    const slideIn = reduceAnimation() ? 0 : Math.max(0, 1 - Math.min(1, sinceLineStart / 0.4));
    const ease = slideIn * slideIn;   // ease-out feel, not a linear slide

    const n = line.length;
    // Reserve extra width per tile (+1.4 rather than a bare fit) and add a
    // flat margin to the gap: the active tile draws 1.12x scale plus a ring
    // pad and a drop shadow that both bleed a few px past its own box, and
    // without this room it can visually collide with its neighbour.
    const size = Math.min(w / (n + 1.4), h * 0.42), step = size * 1.12 + 20 * k;
    // Five or more in a row are wider than the frame with those: the first and the last, lit, stood partly outside it,
    // and of eight the last was hardly in it. The row is as large as the frame holds with a lit tile's ring at either
    // end (drawModeTile's: 12 and its line) and a little paper past it.
    const held = Math.min(1, (w - 44 * k) / ((n - 1) * step + size * 1.12));
    const tileSize = size * held, gap = step * held;
    const x0 = w / 2 - (n - 1) * gap / 2 + ease * w * 0.5;
    const look = modeLook();
    const activePos = line.indexOf(cur.idx);
    line.forEach((symIdx, pos) => {
        const on = symIdx === cur.idx;
        // Tiles already sung follow the Previous tiles settings, tiles to come the Next tiles settings, the one being sung the Main tile size.
        const sung = activePos >= 0 && pos < activePos;
        const fade = on ? 1 : clamp01(0.55 * (sung ? look.prevFade : look.nextFade));
        const opacity = cur.opacity * (1 - ease * 0.7) * fade;
        const s = tileSize * (on ? 1.12 * look.main : 0.9 * (sung ? look.prevSize : look.nextSize));
        drawModeTile(ctx, symIdx, x0 + pos * gap, h * 0.54, s, s, opacity, on, scaffoldLevel, k, on ? time : undefined);
    });

    // Look-ahead: the FIRST tile of the NEXT row, smaller and dimmer, floating above the LAST tile of this row, so
    // the singer sees where the line will pick up before it slides in. Nothing on the last row. It moves and fades
    // with the row. Picture only (no caption, no ring), so it cannot be mistaken for the tile being sung.
    const nextLine = lines[lines.indexOf(line) + 1];
    if (nextLine && nextLine.length) {
        const previewSize = tileSize * 0.7;
        const cx = x0 + (n - 1) * gap;
        const rowTop = h * 0.54 - tileSize * 1.12 / 2;
        const cy = Math.max(previewSize / 2 + 8 * k, rowTop - previewSize / 2 - 12 * k);
        drawModeTile(ctx, nextLine[0], cx, cy, previewSize, previewSize, cur.opacity * (1 - ease * 0.7) * 0.55, false, scaffoldLevel, k);
    }
}

// Now / Next: a large NOW panel and a small NEXT panel, captioned. The
// conveyor leaves "which one is current" implicit in scale and position; this
// states it outright — familiar to anyone using now-and-next boards elsewhere
// in the school day.
function drawNowNextFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number) {
    const cur = activeOrIntro(time, firstStart);
    if (!cur) return;
    const k = frameScale(ctx);
    const scaffoldLevel = currentScaffoldLevel();

    ctx.save();
    ctx.globalAlpha = cur.opacity;
    ctx.fillStyle = 'rgba(20,20,40,.5)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${13 * k}px sans-serif`;
    ctx.fillText('NOW', w * 0.34, h * 0.12);
    ctx.fillText('NEXT', w * 0.74, h * 0.12);
    ctx.strokeStyle = 'rgba(20,20,40,.15)'; ctx.lineWidth = 1 * k;
    ctx.beginPath(); ctx.moveTo(w * 0.56, h * 0.1); ctx.lineTo(w * 0.56, h * 0.92); ctx.stroke();
    ctx.restore();

    const nowSize = Math.min(w * 0.44, h * 0.62);
    const look = modeLook();
    const nowDrawn = Math.min(w * 0.5, h * 0.8, nowSize * look.main);
    drawModeTile(ctx, cur.idx, w * 0.34, h * 0.56, nowDrawn, nowDrawn, cur.opacity, true, scaffoldLevel, k, time);
    const nextIdx = cur.idx + 1;
    if (nextIdx < appState.symbols.length) {
        const nextDrawn = Math.min(w * 0.36, h * 0.8, nowSize * 0.62 * look.nextSize);
        drawModeTile(ctx, nextIdx, w * 0.76, h * 0.56, nextDrawn, nextDrawn, cur.opacity * clamp01(0.8 * look.nextFade), false, scaffoldLevel, k);
    }
}

// Vertical conveyor: the same conveyor maths with the axes swapped, symbols
// rising past a fixed mark instead of sliding across one. Some learners track
// vertical motion more reliably than horizontal, and it fits a portrait screen
// or a tablet stood on end — neither of which the horizontal layout serves.
function drawVerticalConveyorFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number) {
    const k = frameScale(ctx);
    const scaffoldLevel = currentScaffoldLevel();
    const size = Math.min(h * 0.30, w * 0.6);
    const yMark = h * 0.52;

    const activeIdx = activeIndexAt(time);
    if (activeIdx === -1) {
        const opacity = introFadeAt(time, firstStart);
        if (opacity > 0 && appState.symbols.length > 0) {
            drawModeTile(ctx, 0, w / 2, yMark, size, size, opacity, true, scaffoldLevel, k);
        }
        return;
    }

    const sym = appState.symbols[activeIdx];
    const dur = Math.max(0.05, (sym.endTime || 0) - (sym.startTime || 0));
    const frac = Math.max(0, Math.min(1, (time - (sym.startTime || 0)) / dur));
    const gap = size * 1.15;
    // Under Reduce animation the column steps to the next tile at each change instead of rising through the window
    // (and an untimed tile no longer lurches up in its 50 ms).
    const calm = reduceAnimation();
    const off = calm ? 0 : frac * gap;
    const look = modeLook();
    // How many tiles show above and below the one being sung are the Previous and Next tiles counts.
    for (let d = -look.prevCount; d <= look.nextCount; d++) {
        const j = activeIdx + d;
        if (j < 0 || j >= appState.symbols.length) continue;
        const y = yMark + d * gap - off;
        if (y < -size || y > h + size) continue;
        const on = d === 0 && (calm || frac < 0.98);
        const s = size * (on ? 1.15 * look.main : 0.92 * (d < 0 ? look.prevSize : look.nextSize));
        const fade = on ? 1 : clamp01(0.4 * (d < 0 ? look.prevFade : look.nextFade));
        drawModeTile(ctx, j, w / 2, y, s, s, fade, on, scaffoldLevel, k, on ? time : undefined);
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(79,70,229,.35)';
    ctx.setLineDash([6 * k, 5 * k]); ctx.lineWidth = 2 * k;
    ctx.beginPath(); ctx.moveTo(w * 0.12, yMark); ctx.lineTo(w * 0.88, yMark); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
}

/**
 * Whether the board open is a tune written on the stave (Notation's Create, src/workspace/stave-maker.ts). It is shown as
 * its sheet or in lanes (shownMode): its tiles are the boxes of the beats, and a box has no clef of its own, so its note
 * could not be read in a presentation that shows the boxes one at a time. Its music's `stave` says so; a board made from
 * the stave cards has none, as each of its cards is a whole stave.
 */
function isStaveBoard(): boolean {
    return boardResourceOf(appState.origin.resources)?.stave !== undefined;
}

type PresentationMode = StyleConfig['presentationMode'];

/**
 * The presentation a board is shown in, for the one chosen. A tune written on the stave is shown as its sheet, or in lanes
 * while its cues are as Notation made them (lanesBoard). Any other board is shown in the one chosen, but for the lanes,
 * which are for a tune written on the stave and for a board of bells the stave can write: any other is shown on the
 * conveyor instead.
 */
function shownMode(chosen: PresentationMode): PresentationMode {
    if (isStaveBoard()) return chosen === 'sheet' || (isLanesStyle(chosen) && lanesBoard(chosen) !== null) ? chosen : 'sheet';
    return isLanesStyle(chosen) && lanesBoard(chosen) === null ? 'conveyor' : chosen;
}

/**
 * A board as its lanes show it (src/lanes/): the tune the lanes draw the stave from, its cards, and how the video's time
 * and its cues meet the tune's beats. A tune written on the stave has a cue a beat. A board of bells has a cue a card,
 * and a card may be held for several beats.
 */
interface LanesBoard {
    readonly tune: DrawnTune;
    readonly lanes: Lanes;
    /** The beat sounding at a time of the video: -1 before the first. */
    beatAt(time: number): number;
    /** The cue a beat belongs to: a stage hides cues, and a beat is hidden as its cue is. */
    cueOf(beat: number): number;
    /** The colour a beat's box on the stave is covered with at a stage. */
    boxColour(beat: number): string;
    /** What the grid's fourth square says under the title: the time (none for a board, which has no bars) and the key. */
    readonly about: { readonly time: string; readonly key: string };
}

/** The music a board made from cards was made with, as the project keeps it (boardResourceOf). */
type BoardMusic = NonNullable<ReturnType<typeof boardResourceOf>>;

/**
 * Whether the lanes can show the board open: the board as they show it, or why they cannot just now, as a note for the
 * Style panel (`why`) and as the load report says it of a video saved in lanes (`clause`).
 */
interface LanesWay {
    readonly board: LanesBoard | null;
    readonly why: string;
    readonly clause: string;
}

/** Whether a tile is at a place, each edge to half a page pixel (the pictures of a stave board are cut on half pixels). */
function tileIsAt(t: { x: number; y: number; width: number; height: number }, r: { x: number; y: number; width: number; height: number }): boolean {
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
    return near(t.x, r.x) && near(t.y, r.y) && near(t.x + t.width, r.x + r.width) && near(t.y + t.height, r.y + r.height);
}

/**
 * A tune written on the stave as its lanes show it, or why they cannot: its cues are not as Notation made them, one a
 * beat in order, each on its beat's box (a cue moved, taken out or added on the Define or Order view), so the cues'
 * times are not the tune's beats.
 */
function staveLanes(music: BoardMusic): LanesWay {
    const no: LanesWay = {
        board: null,
        why: 'The lanes need the cues as Notation made them, one a beat in order. Undo the change, or make the video again in Notation\'s Create.',
        clause: 'which need its cues as Notation made them, one a beat in order',
    };
    const tune = tuneOf(music.definition as PitchDefinition, music.stave);
    if (!tune) return no;
    const lanes = lanesOf(tune);
    const cues = appState.symbols;
    if (cues.length !== lanes.beats) return no;
    const layout = layoutOf(tune.time, keyOfTune(tune));
    for (let i = 0; i < cues.length; i++) {
        const b = beatBoxOf(layout, i);
        if ((cues[i].pageIndex ?? 0) !== b.page || !tileIsAt(cues[i], b.rect)) return no;
    }
    return {
        board: {
            tune, lanes,
            // A cue a beat: the cue sounding is the beat sounding, and a beat's box is its cue's own picture.
            beatAt: activeIndexAt,
            cueOf: (b) => b,
            boxColour: (b) => tileMaskColor(tileImage(b), tileKeyOf(cues[b]) ?? tileSourceKey(cues[b])),
            about: { time: `${tune.time}/4`, key: `${keyOfTune(tune).name} major` },
        },
        why: '', clause: '',
    };
}

/**
 * A board of bells as its lanes show it in a style, or why they cannot. The stave must be able to write it (its key one
 * of the stave's: src/teach/board-stave.ts), and its cues must be as Pitch's Create made them, one a card in the order
 * the board is read, so that the cards of the video are the notes of its music.
 *
 * A board has no bars, so nothing is said of a time, and of its key only its name: not that it is major, which the board
 * does not say, and not that do is a pitch, which it never is (do is the first note of whichever key is chosen).
 * Its cue is a card: a card held for several beats lights each of them in turn, for an even share of the cue's time.
 */
function bellsLanes(music: BoardMusic, style: LanesStyle): LanesWay {
    const def = music.definition as PitchDefinition;
    // Whether the stave can write it and each note has a bell is worked out without the page (boardLanes), so that a
    // board's video starts in the lanes exactly where they are offered here.
    const fits = boardLanes(def, style);
    if (fits.ok === false) return { board: null, why: fits.why, clause: fits.clause };
    const { read, lanes } = fits;
    const changed: LanesWay = {
        board: null,
        why: 'The lanes need the cues as Pitch\'s Create made them, one a card in the order the board is read. Undo the change, or make the video again from the board.',
        clause: 'which need its cues as Pitch\'s Create made them, one a card in the order the board is read',
    };
    const cues = appState.symbols;
    if (cues.length !== def.events.length) return changed;
    // Page after page, and on each page in the order its cards are read.
    for (let i = 0; i < cues.length;) {
        const page = cues[i].pageIndex ?? 0;
        if (i > 0 && page <= (cues[i - 1].pageIndex ?? 0)) return changed;
        let j = i;
        while (j < cues.length && (cues[j].pageIndex ?? 0) === page) j++;
        if (readingOrder(cues.slice(i, j)).some((at, n) => at !== n)) return changed;
        i = j;
    }
    // The beat each card starts on, and the card each beat is part of.
    const starts: number[] = [], cueOfBeat: number[] = [];
    def.events.forEach((e, i) => {
        starts.push(cueOfBeat.length);
        for (let j = 0; j < e.beats; j++) cueOfBeat.push(i);
    });
    return {
        board: {
            tune: read.tune, lanes,
            beatAt(time) {
                const i = activeIndexAt(time);
                if (i < 0) return -1;
                const beats = def.events[i].beats;
                const from = cues[i].startTime || 0;
                // The cue's own time, as it is tapped or made; where it has no end, a beat lasts as the music's tempo says.
                const each = cues[i].endTime > from ? (cues[i].endTime - from) / beats : 60 / def.tempo;
                let j = 0;
                while (j + 1 < beats && time >= from + (j + 1) * each) j++;
                return starts[i] + j;
            },
            cueOf: (b) => cueOfBeat[b] ?? -1,
            // A board's cue is a card, whose colour is not the stave's paper: a beat's box is covered as the paper is.
            boxColour: () => '#ffffff',
            about: { time: '', key: `Key of ${read.key!}` },
        },
        why: '', clause: '',
    };
}

/**
 * Whether the lanes can show the board open, in a style: the board as they show it, or why not just now. Null where the
 * lanes are not for the board at all: they are for a tune written on the stave and for a board of bells. (A board of
 * hand signs is the same notes, but whether its cards show their words is not kept with its music, so the lanes could
 * not show them as the board does. Written note cards have no do, so they have no bells.)
 */
function lanesWay(style: LanesStyle = 'lanes'): LanesWay | null {
    const music = boardResourceOf(appState.origin.resources);
    if (!music || music.kind !== 'pitch') return null;
    if (music.stave) return staveLanes(music);
    return music.set === 'pitch' ? bellsLanes(music, style) : null;
}

/** The board open as its lanes show it in a style, or null where they cannot (lanesWay). */
function lanesBoard(style: PresentationMode = 'lanes'): LanesBoard | null {
    return lanesWay(isLanesStyle(style) ? style : 'lanes')?.board ?? null;
}

/**
 * The cards the lanes of the board open draw, and the sections' pictures, loaded (at once where they already are): in
 * either style, since a board's rhythm is cut where a style's lines end, and may be said with other cards in the other.
 */
function lanePicturesReady(): Promise<void> {
    const cards = new Set<string>();
    for (const style of LANES_STYLES) for (const id of cardsOf(lanesBoard(style)?.lanes ?? { rhythm: [], bells: [], beats: 0 })) cards.add(id);
    return cards.size ? loadLanePictures([...cards]) : Promise.resolve();
}

/** The cards asked for last, so a frame asks once for those it lacks and is drawn again once they have come. */
let lanePicturesAsked = '';

// Where a hidden card of the lanes is put together before it is faded (src/lanes/draw.ts), as a masked tile of the
// conveyor is on _maskScratch.
let _laneScratch: HTMLCanvasElement | null = null;
function laneLayer(width: number, height: number): CanvasRenderingContext2D | null {
    if (!_laneScratch) _laneScratch = document.createElement('canvas');
    if (_laneScratch.width < width) _laneScratch.width = width;
    if (_laneScratch.height < height) _laneScratch.height = height;
    return _laneScratch.getContext('2d');
}

/** A lanes frame of the board open, at video time `time`; false, with nothing drawn, where it cannot be shown in lanes. */
function drawLanesFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, style: 'lanes' | 'lanesGrid'): boolean {
    const board = lanesBoard(style);
    if (!board) return false;
    const cards = cardsOf(board.lanes);
    if (cards.some((id) => !cardPicture(id)) || !lanePicture('rhythm')) {
        const asked = cards.join(' ');
        if (asked !== lanePicturesAsked) {
            lanePicturesAsked = asked;
            void loadLanePictures(cards).then(() => {
                if (!appState.preview.isPlaying && !exportLocked()) drawPreviewFrame(dom.sync.audio.currentTime || 0);
            });
        }
    }
    const beat = board.beatAt(time);
    note(beat === -1 ? 'lanes before' : `lanes ${beat}`);
    const level = currentScaffoldLevel();
    const syms = appState.symbols;
    const definition = boardResourceOf(appState.origin.resources)!.definition;
    drawLanes(ctx, w, h, {
        style, lanes: board.lanes, beat, background: appState.styleConfig.backgroundColor,
        tune: board.tune, card: cardPicture, icon: lanePicture,
        ...(level > 0 ? {
            // A stage hides cues: a beat is hidden, and in the look, of the cue it is part of.
            stage: {
                hidden: (b: number) => isMasked(syms[board.cueOf(b)]?.removalLevel, level),
                mode: (b: number) => scaffoldMaskModeAt(level, board.cueOf(b)),
                wordBand: appState.scaffold.wordBand,
                boxColour: board.boxColour,
                cardColour: (id: string) => tileMaskColor(cardPicture(id)?.image as HTMLImageElement | undefined, `lane-card:${id}`),
                layer: laneLayer,
            },
        } : {}),
        about: { title: appState.songTitle.trim() || definition.title, ...board.about },
    });
    return true;
}

// "Follow the sheet": draw the current page cropped to its content, glow-
// highlight the active tile, and scroll down smoothly as the sequence advances.
function drawSheetFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
    const cfg = appState.styleConfig;
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(0, 0, w, h);

    const syms = appState.symbols;
    let idx = activeIndexAt(time);
    const preStart = idx === -1;
    if (idx === -1) idx = 0;
    note(preStart ? 'sheet before' : `sheet ${idx}`);
    const sym = syms[idx];
    const pageIdx = sym.pageIndex ?? 0;
    const page = appState.pages[pageIdx];
    if (!page || !page.image) return;

    // The sheet is as wide in the picture as its tiles. A page of cards alone (no sheet behind them) shows more of its paper
    // where that would cut the tallest of them off: one card across, or the last card, on a page by itself.
    const k = frameScale(ctx), tight = pageContentBox(pageIdx);
    const tallest = !page.source && page.symbols.every((s) => !!s.customImage) ? Math.max(...page.symbols.map((s) => s.height)) : 0;
    const wide = Math.max(tight.w, w * tallest / (h - 28 * k)), spare = page.width - wide;
    const box = { ...tight, w: wide, x: spare < 0 ? spare / 2 : Math.min(spare, Math.max(0, tight.x - (wide - tight.w) / 2)) };
    const scale = w / box.w;                 // fit the sheet content to canvas width
    const sheetPxH = box.h * scale;          // full cropped sheet height in canvas px

    // Target scroll places a tile's centre ~38% down the viewport.
    const anchor = h * 0.38;
    const maxScroll = Math.max(0, sheetPxH - h);
    const scrollForSym = (i: number) => {
        const s = syms[i];
        const cyOnSheet = (s.y + s.height / 2 - box.y) * scale;
        return Math.min(maxScroll, Math.max(0, cyOnSheet - anchor));
    };

    // Keep the active tile anchored, then glide to the next tile's anchor over
    // a short window before it takes over — smooth without flinging the current
    // (highlighted) tile out of view when tiles are far apart.
    const activeScroll = scrollForSym(idx);
    let scroll = activeScroll;
    const next = syms[idx + 1];
    // Under Reduce animation the sheet jumps at the change instead of gliding, and the glow holds steady.
    const calm = reduceAnimation();
    if (!calm && !preStart && next && (next.pageIndex ?? 0) === pageIdx) {
        const curStart = sym.startTime || 0;
        const nextStart = next.startTime || 0;
        const dur = nextStart - curStart;
        if (dur > 0.001) {
            const glide = Math.min(0.7, dur * 0.5);
            const gStart = nextStart - glide;
            if (time > gStart) {
                const p = Math.min(1, (time - gStart) / glide);
                scroll = activeScroll + (scrollForSym(idx + 1) - activeScroll) * p;
            }
        }
    }
    if (preStart) scroll = 0;

    // Safety net: never let the highlighted tile leave the viewport.
    if (!preStart) {
        const tileTop = (sym.y - box.y) * scale;
        const tileBot = tileTop + sym.height * scale;
        const margin = 14 * k;
        const lo = tileBot - h + margin;   // scroll at least this to show its bottom
        const hi = tileTop - margin;       // scroll at most this to show its top
        scroll = lo <= hi ? Math.max(lo, Math.min(hi, scroll)) : tileTop - margin;
    }
    scroll = Math.max(0, Math.min(maxScroll, scroll));

    // Draw the visible window of the sheet: while an export holds it (slice B2), from the page drawn again from the
    // board's PDF at the size the frame shows it, as tall as the window can reach.
    const srcY = box.y + scroll / scale;
    const srcH = h / scale;
    const region = { x: box.x, y: box.y, width: box.w, height: Math.min(page.height - box.y, Math.max(box.h, srcH)) };
    const sharpSheet = sharpPageFor(page, region, scale);
    if (!measuringSharp) {
        const r = sharpSheet ? sharpSheet.width / region.width : 1;
        sharpDrawLog?.push({
            kind: 'sheet', frame: [w, h], tile: idx, from: sharpSheet ? 'pdf' : 'page', at: [0, 0], drawn: [w, h],
            source: [box.w * r, srcH * r],
        });
    }
    if (sharpSheet && Math.abs(sharpSheet.width - w) <= 1) {
        // Made at the frame's width: the window is copied pixel for pixel, scrolled by whole pixels.
        const r = sharpSheet.width / region.width;
        ctx.drawImage(sharpSheet.image, 0, Math.round((srcY - region.y) * r), sharpSheet.width, h, 0, 0, sharpSheet.width, h);
    } else if (sharpSheet) {
        const r = sharpSheet.width / region.width;
        const kept = ctx.imageSmoothingQuality;
        ctx.imageSmoothingQuality = smoothingFor(sharpSheet.image, w, sharpSheet.height * (scale / r));
        ctx.drawImage(sharpSheet.image, 0, (srcY - region.y) * r, region.width * r, srcH * r, 0, 0, w, h);
        ctx.imageSmoothingQuality = kept;
    } else {
        ctx.drawImage(page.image, box.x, srcY, box.w, srcH, 0, 0, w, h);
    }

    // Tiles whose picture is a custom image live on the tile, not on the page
    // bitmap — a video-imported project's page is a blank canvas and EVERY tile
    // is one. Composite them into the sheet or those projects play as an empty
    // frame with the glow (and any scaffold masks) painted on nothing.
    page.symbols.forEach((s: SymbolTile) => {
        if (!s.customImage) return;
        const tx = (s.x - box.x) * scale;
        const ty = (s.y - box.y) * scale - scroll;
        const tw = s.width * scale, th = s.height * scale;
        if (ty + th < 0 || ty > h) return;
        const kept = ctx.imageSmoothingQuality;
        const fitted = fitInside({ x: tx, y: ty, width: tw, height: th }, pictureShape(s.customImage));
        ctx.imageSmoothingQuality = smoothingFor(s.customImage, fitted.width, fitted.height);
        drawPictureFitted(ctx, s.customImage, tx, ty, tw, th, true);
        ctx.imageSmoothingQuality = kept;
    });

    // Staged scaffold removal in sheet mode. A physical tile appears once on the
    // sheet, so a repeated phrase can't be shown and hidden at the same instant;
    // we resolve each physical tile to the occurrence NEAREST the playhead (the
    // one the scrolling sheet is actually around) and mask by that occurrence's
    // level. This keeps "first occurrence visible, later hidden" working as the
    // song scrolls past each copy.
    const sheetLevel = currentScaffoldLevel();
    if (sheetLevel > 0) {
        const winner = new Map<string, { s: SymbolTile; idx: number; dist: number }>();
        syms.forEach((s, i) => {
            if ((s.pageIndex ?? 0) !== pageIdx) return;
            const key = tileSourceKey(s);
            const dist = Math.abs(time - (s.startTime || 0));
            const cur = winner.get(key);
            if (!cur || dist < cur.dist) winner.set(key, { s, idx: i, dist });
        });
        winner.forEach(({ s, idx: i }) => {
            if (!isMasked(s.removalLevel, sheetLevel)) return;
            const mx = (s.x - box.x) * scale;
            const my = (s.y - box.y) * scale - scroll;
            const mw = s.width * scale;
            const mh = s.height * scale;
            if (my + mh < 0 || my > h) return; // outside the visible window
            drawContentMask(ctx, tileMaskColor(tileImage(i), tileKeyOf(s) ?? tileSourceKey(s)), mx, my, mw, mh,
                scaffoldMaskModeAt(sheetLevel, i), appState.scaffold.wordBand, k);
        });
    }

    // Glow highlight around the active tile (skip before the song starts). A board written on the stave lights its
    // beat's box instead, as the mock-up the owner approved shows (src/notation/stave-page.ts): filled yellow, or a pale
    // middle in a gold frame where the notes are in their bells' colours (a yellow fill would hide mi, which is yellow).
    if (!preStart) {
        const hx = (sym.x - box.x) * scale;
        const hy = (sym.y - box.y) * scale - scroll;
        const hw = sym.width * scale;
        const hh = sym.height * scale;
        const stave = boardResourceOf(appState.origin.resources)?.stave;
        if (stave) {
            paintLitBox(ctx, { x: hx, y: hy, width: hw, height: hh }, stave.colours, scale);
        } else {
            // Gentle breathing glow (steady under Reduce animation).
            const pulse = calm ? 0.8 : 0.6 + 0.4 * Math.abs(Math.sin(time * 3.0));
            ctx.save();
            ctx.strokeStyle = '#ffd21e';
            ctx.lineWidth = 4 * k;
            ctx.shadowColor = 'rgba(255, 210, 30, ' + pulse.toFixed(2) + ')';
            ctx.shadowBlur = 26 * pulse * k;
            roundRect(ctx, hx - 4 * k, hy - 4 * k, hw + 8 * k, hh + 8 * k, 10 * k);
            ctx.stroke();
            // A second pass thickens the glow without a hard edge.
            ctx.shadowBlur = 44 * pulse * k;
            ctx.globalAlpha = 0.5;
            ctx.stroke();
            ctx.restore();
        }
    }

    // Musical direction caption for the active tile, if any.
    if (!preStart && sym.direction) {
        ctx.save();
        ctx.font = `italic ${20 * k}px Georgia, serif`;
        ctx.fillStyle = '#333';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(255,255,255,0.9)';
        ctx.shadowBlur = 6 * k;
        ctx.fillText(sym.direction, w / 2, h - 22 * k);
        ctx.restore();
    }
}

// Colours used to distinguish the voices/groups of a round or canon.
const VOICE_NAMES = ['Group 1', 'Group 2', 'Group 3', 'Group 4'];

/**
 * Where the lanes' labels end, from the frame's left edge: the widest of them, so that every lane's row has the same
 * room and its cards are one size from lane to lane. A label is drawn 12 units in, with 9 units of padding each side.
 */
function laneLabelsEnd(ctx: CanvasRenderingContext2D, labels: readonly string[], k: number): number {
    ctx.save();
    ctx.font = `bold ${13 * k}px sans-serif`;
    const widest = Math.max(0, ...labels.map((label) => ctx.measureText(label).width));
    ctx.restore();
    return 12 * k + widest + 18 * k;
}

// Render the round: each voice is the same sequence shifted later by roundGap,
// drawn in its own horizontal band, colour-coded, separated by divider lines.
function drawRoundFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number, voices: number, gap: number, loopStartTime: number) {
    const bandH = h / voices;
    const k = frameScale(ctx);
    const labelsEnd = laneLabelsEnd(ctx, Array.from({ length: voices }, (_, v) => VOICE_NAMES[v % VOICE_NAMES.length]), k);

    for (let v = 0; v < voices; v++) {
        const tint = VOICE_COLORS[v % VOICE_COLORS.length];
        const cy = bandH * v + bandH / 2;
        // Following voices are the same melody entering `gap` seconds later each.
        const effTime = time - v * gap;
        // The leader sings the whole song; followers sing from the loop start.
        const voiceStart = v === 0 ? firstStart : loopStartTime;

        // Subtle band wash in the voice colour.
        ctx.save();
        ctx.globalAlpha = LANE_WASH;
        ctx.fillStyle = tint;
        ctx.fillRect(0, bandH * v, w, bandH);
        ctx.restore();

        // Group label pill on the left.
        ctx.save();
        ctx.font = `bold ${13 * k}px sans-serif`;
        ctx.textBaseline = 'middle';
        const label = VOICE_NAMES[v % VOICE_NAMES.length];
        const lw = ctx.measureText(label).width + 18 * k;
        ctx.fillStyle = tint;
        roundRect(ctx, 12 * k, cy - 13 * k, lw, 26 * k, 13 * k);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.fillText(label, 12 * k + lw / 2, cy + 1);
        ctx.restore();

        // Has this voice started yet?
        if (effTime < voiceStart) {
            const secondsUntil = voiceStart - effTime; // song-time until this voice enters
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (v > 0 && appState.styleConfig.roundCountdown && gap > 0.2) {
                // Self-conducting count-in: count the song's beats (from the
                // chosen time signature) across the loop, so the group can start
                // itself in time. e.g. 4/4 shows 4·3·2·1 over the run-up.
                const beats = Math.max(1, Math.min(8, appState.styleConfig.roundCountInBeats || 4));
                const beatDur = gap / beats;
                const elapsed = gap - secondsUntil;              // 0 → gap through the count-in
                const beatIdx = Math.min(beats - 1, Math.max(0, Math.floor(elapsed / beatDur)));
                // Under Reduce animation the number holds still and changes on the beat; above three beats a second
                // it counts every other beat.
                const calm = reduceAnimation();
                const every = calm && beatDur < 1 / 3 ? 2 : 1;
                const n = beats - (beatIdx - (beatIdx % every)); // counts beats → 1
                const f = (elapsed - beatIdx * beatDur) / beatDur; // 0→1 within the beat
                const pop = calm ? 1 : 1 + 0.28 * (1 - f);       // pops as each beat lands
                note(`count ${v} ${n}`);
                ctx.fillStyle = tint;
                ctx.font = `bold ${Math.round(Math.min(bandH * 0.6, 92 * k) * pop)}px sans-serif`;
                ctx.globalAlpha = calm ? 1 : 0.4 + 0.6 * (1 - f);
                ctx.fillText(String(n), w / 2, cy);
                ctx.globalAlpha = 0.85;
                ctx.fillStyle = tint;
                ctx.font = `bold ${13 * k}px sans-serif`;
                ctx.fillText('GET READY', w / 2, cy + Math.min(bandH * 0.36, 56 * k));
            } else {
                ctx.globalAlpha = 0.5;
                ctx.fillStyle = tint;
                ctx.font = `italic ${15 * k}px sans-serif`;
                ctx.fillText(v === 0 ? '♪ singing…' : 'coming in…', w / 2, cy);
                note(`waiting ${v}`);
            }
            ctx.restore();
        } else {
            // Once a voice finishes its line it doesn't freeze on the last tile
            // — it loops the marked phrase (a short vamp) in wall-clock unison
            // with the other finished voices, until the trailing voice catches
            // up so the round ends together. (Real rounds resolve this way.)
            let sampleTime = effTime;
            const phrase = roundPhraseSpan();
            const lineEnd = roundLineEndTime();
            if (phrase && effTime >= lineEnd) {
                const into = time - lineEnd; // wall-clock → shared by all finished voices
                sampleTime = phrase.startT + (into - Math.floor(into / phrase.dur) * phrase.dur);
            }
            const activeIdx = activeIndexAt(sampleTime);
            if (activeIdx !== -1) {
                note(`voice ${v} ${activeIdx}`);
                drawVoiceConveyor(ctx, activeIdx, w, cy, bandH, tint, 0, Number.MAX_SAFE_INTEGER, labelsEnd);
            }
        }

        // Divider line between bands.
        if (v > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(120,120,140,0.55)';
            ctx.lineWidth = 2 * k;
            ctx.setLineDash([8 * k, 6 * k]);
            ctx.beginPath();
            ctx.moveTo(0, bandH * v);
            ctx.lineTo(w, bandH * v);
            ctx.stroke();
            ctx.restore();
        }
    }
}

// Render a canon: every voice sings its phrase of the same line, each a whole
// number of tiles behind the leader (canonTileOffset). Unlike the
// round it does not loop to a forced unison finish — voices simply hold on the
// last tile once done. `lanes` are the voices given a band, top to bottom (0 is
// the leader); `preroll` is the count-in run-up length in seconds.
function drawCanonFrame(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, firstStart: number, lanes: readonly number[], preroll: number) {
    const bandH = h / lanes.length;
    const k = frameScale(ctx);
    const labelsEnd = laneLabelsEnd(ctx, lanes.map((v) => 'Voice ' + (v + 1)), k);
    const beats = Math.max(1, Math.min(8, appState.styleConfig.canonCountInBeats || 4));

    const syms = appState.symbols;
    for (let lane = 0; lane < lanes.length; lane++) {
        const v = lanes[lane];
        const tint = VOICE_COLORS[v % VOICE_COLORS.length];
        const cy = bandH * lane + bandH / 2;
        // The leader sings the whole line; a follower sings the phrase it was
        // given, a whole number of tiles behind.
        let pStart = v === 0 ? 0 : canonPhraseStart(v);
        let pEnd = v === 0 ? Math.max(0, syms.length - 1) : canonPhraseEnd(v);
        // Locked to the leader while it sings, then on its own recorded rhythm.
        const target = canonVoiceTileAt(v, time);
        // Once its phrase is done, a voice with an ending to sing (its repeats of the loop, or the unison pass) sings
        // the loop's tiles, which need not lie inside its own phrase: its lane runs over both (KD68: it stopped on the
        // last tile of its phrase while the other lanes sang on).
        const loop = canonLoopBounds();
        const ending = !!loop && time >= canonPhraseEndTime(v)
            && (canonLoopRepeatsFor(v) > 0 || (canonUnisonOn() && canonUnisonTileAt(time) >= 0));
        if (ending && loop) {
            pStart = Math.min(pStart, loop.start);
            pEnd = Math.max(pEnd, loop.end);
        }
        // Count-ins are a genuine time quantity, so they still work in seconds —
        // measured to the real moment this voice enters.
        const enterT = v === 0 ? firstStart : canonEntryTime(v);

        // Subtle band wash in the voice colour.
        ctx.save();
        ctx.globalAlpha = LANE_WASH;
        ctx.fillStyle = tint;
        ctx.fillRect(0, bandH * lane, w, bandH);
        ctx.restore();

        // Voice label pill on the left.
        ctx.save();
        ctx.font = `bold ${13 * k}px sans-serif`;
        ctx.textBaseline = 'middle';
        const label = 'Voice ' + (v + 1);
        const lw = ctx.measureText(label).width + 18 * k;
        ctx.fillStyle = tint;
        roundRect(ctx, 12 * k, cy - 13 * k, lw, 26 * k, 13 * k);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.fillText(label, 12 * k + lw / 2, cy + 1);
        ctx.restore();

        if (target < pStart) {
            // Not started yet: count-in for followers, else a gentle status line.
            const secondsUntil = enterT - time; // song-time until this voice enters
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (v > 0 && appState.styleConfig.canonCountdown && preroll > 0.2 && secondsUntil <= preroll) {
                // Self-conducting count-in across the run-up: e.g. 4·3·2·1.
                const beatDur = preroll / beats;
                const elapsed = preroll - secondsUntil;          // 0 → preroll through the count-in
                const beatIdx = Math.min(beats - 1, Math.max(0, Math.floor(elapsed / beatDur)));
                // Under Reduce animation the number holds still and changes on the beat; above three beats a second
                // it counts every other beat.
                const calm = reduceAnimation();
                const every = calm && beatDur < 1 / 3 ? 2 : 1;
                const n = beats - (beatIdx - (beatIdx % every)); // counts beats → 1
                const f = (elapsed - beatIdx * beatDur) / beatDur; // 0→1 within the beat
                const pop = calm ? 1 : 1 + 0.28 * (1 - f);       // pops as each beat lands
                note(`count ${v} ${n}`);
                ctx.fillStyle = tint;
                ctx.font = `bold ${Math.round(Math.min(bandH * 0.6, 92 * k) * pop)}px sans-serif`;
                ctx.globalAlpha = calm ? 1 : 0.4 + 0.6 * (1 - f);
                ctx.fillText(String(n), w / 2, cy);
                ctx.globalAlpha = 0.85;
                ctx.fillStyle = tint;
                ctx.font = `bold ${13 * k}px sans-serif`;
                ctx.fillText('GET READY', w / 2, cy + Math.min(bandH * 0.36, 56 * k));
            } else {
                ctx.globalAlpha = 0.5;
                ctx.fillStyle = tint;
                ctx.font = `italic ${15 * k}px sans-serif`;
                ctx.fillText(v === 0 ? '♪ singing…' : 'coming in…', w / 2, cy);
                note(`waiting ${v}`);
            }
            ctx.restore();
        } else {
            // Clamp into this voice's phrase (and its ending): it holds the last tile once done rather than running on
            // through the rest of the line.
            const activeIdx = Math.max(pStart, Math.min(pEnd, target));
            if (activeIdx >= 0 && activeIdx < syms.length) {
                // Bound the context tiles to the same tiles, not just the active one.
                note(`voice ${v} ${activeIdx}`);
                drawVoiceConveyor(ctx, activeIdx, w, cy, bandH, tint, pStart, pEnd, labelsEnd);
            }
        }

        // Divider line between bands.
        if (lane > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(120,120,140,0.55)';
            ctx.lineWidth = 2 * k;
            ctx.setLineDash([8 * k, 6 * k]);
            ctx.beginPath();
            ctx.moveTo(0, bandH * lane);
            ctx.lineTo(w, bandH * lane);
            ctx.stroke();
            ctx.restore();
        }
    }
}

// One voice's row (the cards before, the card in focus, the cards after) in a band centred at cy, each tile sat on
// a colour-coded card so that each group can follow its own colour. Every card in the row is one size (KD28;
// src/runtime/lane-cards.ts), with its picture fitted inside it in the picture's own shape. The card in focus is
// told from the others by its ring, its stronger colour and its full strength; the others fade as the style says.
// `minIndex`/`maxIndex` bound the tiles this voice may show at all. A canon
// follower sings only its own phrase (and, in its ending, the loop), so the faded
// prev/next context tiles must stay inside it — otherwise a voice whose phrase starts at tile 10 shows tile 9
// beside it, a tile that voice never sings. A round gives the whole line, since every voice sings everything.
// `clearLeft` is where the lanes' labels end (laneLabelsEnd): no card is drawn under one.
function drawVoiceConveyor(
    ctx: CanvasRenderingContext2D, activeIndex: number, w: number, cy: number, bandH: number, tint: string,
    minIndex: number, maxIndex: number, clearLeft: number,
) {
    const cfg = appState.styleConfig;
    const scaffoldLevel = currentScaffoldLevel();
    const card = laneCards({
        frameWidth: w, laneHeight: bandH, scale: frameScale(ctx), labelEnd: clearLeft,
        shape: laneCardShape(appState.symbols.map((s) => s.width / s.height)),
        nextCount: cfg.nextCount, prevCount: cfg.prevCount, spacing: cfg.spacing,
        tileScale: cfg.activeScale,
    });
    const cx = w / 2;
    // With one size of card the ring says which is in focus: the voice's colour, made to stand out from its lane.
    const ring = ringColour(tint, cfg.backgroundColor);

    const drawTile = (idx: number, x: number, opacity: number, active: boolean) => {
        const img = tileImage(idx);
        if (!img) return;
        const left = x - card.width / 2, top = cy - card.height / 2;
        ctx.save();
        // Colour-coded card behind the tile.
        ctx.fillStyle = tint;
        ctx.globalAlpha = opacity * (active ? 0.22 : 0.14);
        roundRect(ctx, left, top, card.width, card.height, card.pad);
        ctx.fill();
        if (active) {
            ctx.globalAlpha = opacity;
            ctx.strokeStyle = ring;
            ctx.lineWidth = card.ring;
            roundRect(ctx, left, top, card.width, card.height, card.pad);
            ctx.stroke();
        }
        ctx.globalAlpha = opacity;
        // The picture in its own shape, as large as the card's inside allows, in the card's middle.
        const drawn = pictureInCard(card, img.width, img.height);
        // Staged scaffold removal (rounds/canons share the assignment per voice).
        drawTilePicture(ctx, idx, img, x - drawn.width / 2, cy - drawn.height / 2, drawn.width, drawn.height, scaffoldLevel);
        ctx.restore();
    };

    // Next — never past this voice's own last sung tile.
    const lastIdx = Math.min(maxIndex, appState.symbols.length - 1);
    for (let i = cfg.nextCount; i >= 1; i--) {
        if (activeIndex + i <= lastIdx) drawTile(activeIndex + i, cx + i * card.step, cfg.nextOpacity * Math.pow(0.8, i - 1), false);
    }
    // Prev — never before this voice's own first sung tile.
    for (let i = 1; i <= cfg.prevCount; i++) {
        if (activeIndex - i >= minIndex) drawTile(activeIndex - i, cx - i * card.step, cfg.prevOpacity * Math.pow(0.8, i - 1), false);
    }
    // Active
    drawTile(activeIndex, cx, 1.0, true);
}

// --- Video Rendering ---

// The render overlay: a bar, a percentage, a time estimate and a working Cancel.
// A practice-video batch can run for minutes, so "is this worth waiting for?"
// has to be answerable from the screen.
let renderAbort: AbortController | null = null;

/** Whether an export is running, or waiting under the overlay to start: no other may start meanwhile (KD30). */
function exportLocked(): boolean {
    return renderAbort !== null || exportWaiting !== null;
}
/** The control the export now starting was asked from, until the lock takes it: the focus goes back to it at the end. */
let exportFrom: HTMLElement | null = null;
/** What the lock made inert, and where the focus goes back to. */
let pageLock: { inert: HTMLElement[]; from: HTMLElement | null } | null = null;

/**
 * While an export runs, or waits to start, everything behind its overlay is inert: no click, tap, key or focus reaches
 * it, so nothing can change the project, the stage or the style part of the way through, or start a second export
 * (KD29 to KD31). The focus goes to the overlay itself, so Enter and Space press nothing; Cancel is a Tab away.
 */
function lockPage() {
    if (pageLock) return;
    const focused = document.activeElement;
    const from = exportFrom ?? (focused instanceof HTMLElement && focused !== document.body ? focused : null);
    exportFrom = null;
    // Everything but the overlay and the elements it sits in: the siblings of each, up to the body.
    const inert: HTMLElement[] = [];
    for (let node: HTMLElement = dom.rendering.overlay; node !== document.body && node.parentElement; node = node.parentElement) {
        for (const el of Array.from(node.parentElement.children)) {
            if (el !== node && el instanceof HTMLElement && !el.inert) {
                el.inert = true;
                inert.push(el);
            }
        }
    }
    pageLock = { inert, from };
    dom.rendering.overlay.focus();
}
/** The page is the person's again, with the focus back on the control the export was asked from, where it still is. */
function unlockPage() {
    if (!pageLock) return;
    const { inert, from } = pageLock;
    pageLock = null;
    for (const el of inert) el.inert = false;
    if (from?.isConnected) from.focus();
}

function beginRenderUI(title: string) {
    renderAbort = new AbortController();
    // Reduce animation is decided once for the whole export, so a video is either calm or not throughout.
    exportReduce = null;
    exportReduce = reduceAnimation();
    // The pictures it draws are held until it ends, whatever else happens meanwhile.
    exportTileKeys = songTileKeys();
    for (const k of exportTileKeys) tileRasters.pin(k);
    dom.rendering.overlay.style.display = 'flex';
    // Its title is read out as the dialog's name, once it has the focus.
    renderStep(title, false);
    setRenderProgress(0, '');
    lockPage();
    return renderAbort.signal;
}
function endRenderUI() {
    exportReduce = null;
    for (const k of exportTileKeys) tileRasters.unpin(k);
    exportTileKeys = [];
    endExportPictures();
    dom.rendering.overlay.style.display = 'none';
    renderAbort = null;
    unlockPage();
}
let _lastProgressPct = -1;
function setRenderProgress(frac: number, eta: string) {
    const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
    // The text only changes 100 times over the whole render; writing it every
    // frame is a layout pass competing with the render it is measuring.
    if (pct !== _lastProgressPct) {
        _lastProgressPct = pct;
        dom.rendering.progressText.textContent = pct + '%';
        if (dom.rendering.progressBar) (dom.rendering.progressBar as HTMLElement).style.width = pct + '%';
        dom.rendering.progress?.setAttribute('aria-valuenow', String(pct));
    }
    if (dom.rendering.eta && dom.rendering.eta.textContent !== eta) dom.rendering.eta.textContent = eta;
}
/**
 * Name what the export is doing now. The overlay's title says it on the screen. A step that comes part of the way
 * through (the stage being made, packing the videos, cancelling) is also said in the overlay's status, since a screen
 * reader reads the dialog's name as it opens and not when it changes (B3.9). `say` is false for a name it reads then,
 * which leaves the status empty: nothing an earlier step or export said is left there to be read again.
 */
function renderStep(text: string, say = true) {
    if (dom.rendering.title) dom.rendering.title.textContent = text;
    if (dom.rendering.status) dom.rendering.status.textContent = say ? text : '';
}
function etaText(elapsedMs: number, frac: number): string {
    if (frac <= 0.02) return '';
    const remain = Math.round((elapsedMs / frac - elapsedMs) / 1000);
    if (remain < 1) return 'Almost done…';
    if (remain < 60) return `About ${remain}s left`;
    return `About ${Math.round(remain / 60)} min left`;
}

/** Raised when the user presses Cancel. Callers unwind quietly. */
class RenderCancelled extends Error {
    constructor() { super('Render cancelled'); this.name = 'RenderCancelled'; }
}

// --- The backing track against the full track (docs/plan.md, "Alignment check") --------------------------------------
//
// A project with a full track and a backing track of the teacher's own has the two compared when it reaches the
// Result view: decoded here, measured in a Worker (src/runtime/align.ts, src/audio/align.ts). What the check finds is
// shown in one line under the preview. A correction changes what a Backing video plays only once it is accepted:
// by the teacher (the line's "Line it up", or the panel, src/ui/align-panel.ts), or by the check itself for a project
// just made here, when it is sure, and then it is said and can be undone. Each acceptance is one step of Undo, and
// none is made while the teacher is on another view.
//
// The correction belongs to two tracks, named by content. `appState.alignment` is what the project holds; it is in
// force only while the two tracks held are those two. A board made from cards has tracks the app makes itself, which
// line up by construction: it has no check and no correction.

/** The check of the two tracks held. Not part of the project: it is found again whenever it is needed. */
const alignRun = {
    /** The two files the check is of, as held; how long each is, once the check has decoded them; and their content. */
    files: null as { full: File; backing: File; seconds?: { full: number; backing: number } } | null,
    hashes: null as { full: string; backing: string } | null,
    phase: 'none' as AlignView['phase'],
    check: null as AlignmentCheck | null,
    /** Stops the Worker of a check still running. */
    cancel: null as (() => void) | null,
    /** Counts the checks begun, so one overtaken by another changes nothing when it ends. */
    run: 0,
    /** The correction held was applied by the check itself, and has not been said to be anyone's choice since. */
    auto: false,
    /** The project was made here from its files, so a sure result is applied by itself. One opened from a file is not. */
    fresh: false,
    /** A result to apply by itself that arrived while the teacher was on another view: it waits for the Result view. */
    waiting: null as ModelAlignment | null,
};
let alignPanel: AlignPanel | null = null;
/** What the project about to begin holds: set by the two ways a project begins with something to say, and taken once. */
let alignmentToBegin: { held: ModelAlignment | null; fresh: boolean } | null = null;
let versionsPanel: VersionsPanel | null = null;
/** The Reduced vocal the project about to begin holds: set where a project is opened from a file, and taken once. */
let versionsToBegin: ModelVersions | null = null;

/** Whether the open project has two tracks of the teacher's own to compare. */
function alignmentApplies(): boolean {
    return !!appState.files.audioVocal && !!appState.files.audioBacking && appState.mode !== 'board'
        && makeVariant === null && !makeActive && !appState.origin.resources?.length;
}

async function trackHashes(): Promise<{ full: string; backing: string } | null> {
    const { audioVocal, audioBacking } = appState.files;
    if (!audioVocal || !audioBacking) return null;
    const [full, backing] = await Promise.all([assetOfFile(audioVocal, 'audio'), assetOfFile(audioBacking, 'audio')]);
    return full && backing ? { full: full.id, backing: backing.id } : null;
}

/** Whether the check on hand is of the two files held now. */
const alignRunCurrent = (): boolean =>
    !!alignRun.files && alignRun.files.full === appState.files.audioVocal && alignRun.files.backing === appState.files.audioBacking;

/** What the line and the panel show. */
function alignView(): AlignView {
    const applies = alignmentApplies();
    const current = applies && alignRunCurrent();
    return {
        applies,
        phase: current ? alignRun.phase : 'none',
        check: current ? alignRun.check : null,
        hashes: current ? alignRun.hashes : null,
        held: current && alignmentHolds(appState.alignment, alignRun.hashes) ? appState.alignment : null,
        auto: current && alignRun.auto,
    };
}

/** The correction in force: the one the project holds, if it was made for exactly the two tracks held now. */
async function alignmentInForce(): Promise<ModelAlignment | null> {
    const held = appState.alignment;
    if (!held || !alignmentApplies()) return null;
    return alignmentHolds(held, await trackHashes()) ? held : null;
}

/** The backing track as a Backing video plays it: where the full track is, once a correction is in force. */
async function alignedBacking(audioCtx: BaseAudioContext, buffer: AudioBuffer): Promise<AudioBuffer> {
    const held = await alignmentInForce();
    if (!held || !alignmentMoves(held)) return buffer;
    return correctRecording(buffer, held, (channels, length, rate) => audioCtx.createBuffer(channels, length, rate));
}

function showAlignment() {
    alignPanel?.show();
    // What the check finds, and what is accepted, is also what says whether the two tracks may be mixed.
    versionsPanel?.show();
    // And a correction, or a Reduced vocal, can change how long a video's sound is.
    showVideoLength();
}

/** Take up a correction, or none: one step of Undo, and the line and the panel follow. */
function acceptAlignment(next: ModelAlignment | null, auto = false) {
    appState.alignment = next;
    alignRun.auto = auto;
    saveHistoryState();
    showAlignment();
}

/** Let go of the check on hand, stopping it if it is still running. */
function clearAlignCheck() {
    alignRun.run++;
    alignRun.cancel?.();
    alignRun.cancel = null;
    alignRun.files = null;
    alignRun.hashes = null;
    alignRun.phase = 'none';
    alignRun.check = null;
    alignRun.auto = false;
    alignRun.waiting = null;
}

/** A project begins: the last one's check and correction are not its own. */
function beginAlignment() {
    const begin = alignmentToBegin;
    alignmentToBegin = null;
    alignPanel?.close();
    clearAlignCheck();
    appState.alignment = begin?.held ?? null;
    alignRun.fresh = begin?.fresh ?? false;
    versionsPanel?.close();
    appState.versions = versionsToBegin;
    versionsToBegin = null;
    showAlignment();
}

/** One of the two tracks, decoded. */
const decodeTrack = async (ctx: BaseAudioContext, file: File): Promise<AudioBuffer> => ctx.decodeAudioData(await file.arrayBuffer());

/** Both tracks, decoded for the panel's listening loop. */
async function decodeBothTracks(ctx: BaseAudioContext): Promise<{ full: AudioBuffer; backing: AudioBuffer }> {
    const { audioVocal, audioBacking } = appState.files;
    if (!audioVocal || !audioBacking) throw new Error('The project does not have two tracks.');
    const [full, backing] = await Promise.all([decodeTrack(ctx, audioVocal), decodeTrack(ctx, audioBacking)]);
    return { full, backing };
}

/**
 * Compare the two tracks held, unless that has been done (or is being done) for these very files. Called when the
 * Result view opens. The result changes nothing by itself, with one exception the plan sets: in a project just made
 * here, a result the check is sure of is applied, said in the line, and is one step of Undo.
 */
async function refreshAlignment() {
    if (!alignmentApplies()) {
        clearAlignCheck();
        showAlignment();
        return;
    }
    if (alignRunCurrent() && (alignRun.phase === 'checking' || alignRun.phase === 'done')) {
        const waiting = alignRun.waiting;
        alignRun.waiting = null;
        if (waiting && !appState.alignment) acceptAlignment(waiting, true);
        else showAlignment();
        return;
    }
    clearAlignCheck();
    const run = alignRun.run;
    const files: NonNullable<typeof alignRun.files> = { full: appState.files.audioVocal!, backing: appState.files.audioBacking! };
    alignRun.files = files;
    alignRun.phase = 'checking';
    showAlignment();
    try {
        const hashes = await trackHashes();
        if (run !== alignRun.run) return;
        if (!hashes) throw new Error('A track could not be read.');
        alignRun.hashes = hashes;
        // Any rate will do for measuring: the check works at 22.05 kHz, and this is twice that.
        const ctx = new OfflineAudioContext(1, 1, 44100);
        const [full, backing] = await Promise.all([decodeTrack(ctx, files.full), decodeTrack(ctx, files.backing)]);
        // How long the two tracks are, for the lines that say how long a video will be (showVideoLength, which
        // showAlignment calls when the check has answered).
        files.seconds = { full: full.duration, backing: backing.duration };
        if (run !== alignRun.run) return;
        const work = alignInWorker(pcmOf(full), pcmOf(backing));
        alignRun.cancel = work.cancel;
        const check = await work.result;
        if (run !== alignRun.run) return;
        alignRun.cancel = null;
        alignRun.check = check;
        alignRun.phase = 'done';
        const sure = alignRun.fresh && !appState.alignment ? sureCorrection(check) : null;
        if (sure) {
            const found: ModelAlignment = {
                ...sure,
                levelDb: Math.round(check.levelDb * 100) / 100,
                confidence: Math.round(check.confidence * 1000) / 1000,
                status: check.status,
                method: 'auto',
                checked: false,
                checkedHashes: { ...hashes },
            };
            // Applied where its line can be read. A teacher who has gone back to another view meanwhile (to tap the
            // song again, say) is not given a new step of Undo under their hands: it waits for them to come back.
            if (appState.currentView === 'result-view') {
                acceptAlignment(found, true);
                return;
            }
            alignRun.waiting = found;
        }
    } catch (e) {
        if (run !== alignRun.run) return;
        if ((e as Error)?.name !== 'AbortError') console.warn('The backing track could not be checked against the full track:', e);
        alignRun.cancel = null;
        alignRun.phase = 'failed';
    }
    showAlignment();
}

// ---- Named versions: Full, Reduced vocal, Backing only -------------------------------------------------------------
//
// One project, one set of pictures and cue times, three versions of its sound (src/audio/versions.ts). Full and
// Backing only are the two tracks, as they always were. The Reduced vocal is the two mixed so that the singing is
// quieter, at a level the teacher chooses in its panel (src/ui/versions-panel.ts). `appState.versions` is what the
// project holds: nothing until a teacher makes the version, and then its level. Each change is one step of Undo.
//
// Whether the two tracks may be mixed is never held. It is worked out each time it is asked, from the check of the
// two tracks held and from what the teacher has accepted, and a mix that may not be made is not made: the panel says
// why, and the export refuses.

/** Whether a Reduced vocal may be made of the two tracks held now, with what gain and from where; or why not. */
function reducedNow(): Reduced {
    const v = alignView();
    return reducedVocal({
        two: v.applies,
        phase: v.phase,
        check: v.check,
        held: v.held ? { offsetSec: v.held.offsetSec, driftPpm: v.held.driftPpm, checked: v.held.checked } : null,
    });
}

/** What the Reduced vocal's button and panel show. */
function versionsView(): VersionsView {
    return {
        // A project with both of the teacher's own tracks: the line the button is on is shown for no other.
        applies: alignmentApplies(),
        held: appState.versions,
        reduced: reducedNow(),
        songSec: dom.sync.audio.duration || 0,
        previewSec: dom.sync.audio.currentTime || 0,
    };
}

/** Take up the versions the project holds, or none: one step of Undo, and the panel follows. */
function acceptVersions(next: ModelVersions | null) {
    appState.versions = next;
    saveHistoryState();
    versionsPanel?.show();
    showVideoLength();   // a Reduced vocal made or removed is a video more or fewer
}

/**
 * The Reduced vocal's sound: the two tracks decoded in the given context, the backing track read where the mix reads
 * it, and the two added with the singing at the version's level. Refused, with the reason, where the project has no
 * Reduced vocal or its two tracks may not be mixed: nothing is mixed anyway.
 */
async function reducedVocalSound(audioCtx: BaseAudioContext): Promise<AudioBuffer> {
    const versions = appState.versions;
    if (!versions) throw new ExportFailure('not-mixed', 'not-made');
    const allowed = reducedNow();
    if (allowed.ok === false) throw new ExportFailure('not-mixed', allowed.why);
    // Each recording is held only as long as it is needed: a three-minute song is some 70 MB a track, decoded.
    let full: AudioBuffer, backing: AudioBuffer;
    try {
        ({ full, backing } = await decodeBothTracks(audioCtx));
    } catch (e) {
        throw new ExportFailure('decode', e);
    }
    const make = (channels: number, length: number, rate: number) => audioCtx.createBuffer(channels, length, rate);
    if (placeMoves(allowed.place)) backing = await correctRecording(backing, allowed.place, make);
    return mixRecording(full, backing, versions.reducedVocal.voice, allowed.gain, make);
}

// Decode what an export plays and work out how long the video runs.
// The Full video plays ONE track, the complete mix (the 'vocal' / main track), and the Backing video ONE, the
// instrumental: each exactly as before there were versions. Only the Reduced vocal adds the two, and only where they
// are one recording, lined up, with the gains that make the band as loud as it was (reducedVocalSound): two tracks
// simply played together play what they share twice, which comes out doubled and echoing.
async function exportAudioAndDuration(audioCtx: BaseAudioContext, mode: VersionKind) {
    if (mode === 'reduced') {
        const mixed = await reducedVocalSound(audioCtx);
        return { buffer: mixed, dur: Math.max(mixed.duration, tileTimelineDuration()) };
    }
    let dur = 0;
    let buffer: AudioBuffer | null = null;
    const track = mode === 'full'
        ? (appState.files.audioVocal || appState.files.audioBacking)
        : appState.files.audioBacking;
    if (track) {
        // A song that cannot be read stops the export: a video made without it would be silent (B3.5).
        try {
            buffer = await track.arrayBuffer().then(ab => audioCtx.decodeAudioData(ab));
        } catch (e) {
            throw new ExportFailure('decode', e);
        }
        // A Backing video plays the backing track where the full track is, once a correction has been accepted. Until
        // then, and for a pair that lines up, it plays the track exactly as its file has it.
        if (mode === 'backing') buffer = await alignedBacking(audioCtx, buffer);
        dur = Math.max(dur, buffer.duration);
    }
    // The video must span the whole synced song even for a backing render with no
    // separate instrumental. Stems are the same length and tiles are timed off the
    // vocal sync, so fall back to the vocal's duration (for length only).
    if (dur === 0 && appState.files.audioVocal) {
        try {
            const vb = await appState.files.audioVocal.arrayBuffer().then(ab => audioCtx.decodeAudioData(ab));
            dur = Math.max(dur, vb.duration);
        } catch (e) { console.warn('Could not decode vocal track for duration:', e); }
    }
    return { buffer, dur: Math.max(dur, tileTimelineDuration()) };
}

// How long the tiles need, independent of any audio: the last tile's end plus a
// short tail, extended for a canon to the last of its voices to stop. Each
// following voice fires at its entry tile and only then sings its phrase, so the
// video has to outlast the leader's line or the later voices are cut off
// mid-phrase; and the leader sings its ending loop after its line, which can run
// on after the last following voice has stopped. The video keeps that too (the
// owner, 22 December 2026: "Retain the complete leader's ending loop").
function tileTimelineDuration(): number {
    const syms = appState.symbols;
    if (!syms.length) return 0;
    const last = syms[syms.length - 1];
    let dur = (last.endTime || last.startTime || 0) + 1.5;
    if (appState.styleConfig.canonEnabled) {
        const voices = Math.max(2, Math.min(4, appState.styleConfig.canonVoices || 2));
        for (let v = 0; v < voices; v++) if (canonHasEntry(v)) dur = Math.max(dur, canonVoiceEndTime(v) + 1.5);
    }
    return dur;
}

// ---- How long a video will be, said before it is made --------------------------------------------------------------
//
// A video runs as long as its sound or its pictures, whichever is longer (exportAudioAndDuration), and where the
// pictures are the longer it ends in pictures with no sound: nothing is played to fill the time (src/render.ts,
// fitTrack). The page says both beside the video buttons before a video is made: how long it will be, always; and
// where the sound ends, where pictures go on after it (src/runtime/video-length.ts has the words). The lengths are
// worked out as an export works them out, so what is said is what is made. Nothing is decoded for it: the tracks'
// lengths are read from decodes the app has made already, the song's for its waveform and, with two tracks, the
// check's of the two.

/** The rate a corrected track's length is worked out at: a length in seconds is the same at any, to a sample. */
const LENGTH_RATE = 48000;
/** How long the backing track's sound is once it is put where `place` says (src/audio/align-apply.ts). */
const placedSeconds = (sec: number, place: { offsetSec: number; driftPpm: number }): number =>
    correctedLength(Math.round(sec * LENGTH_RATE), LENGTH_RATE, place) / LENGTH_RATE;

/**
 * The videos the page offers, each as an export would make it now: how long it runs, and where its sound ends. None
 * while a track's length is not known: a song that could not be read, or two tracks the check has not decoded. So
 * none for a video made from a Create page or a ready-made activity either: their two tracks are the app's own, which
 * have no check (alignmentApplies), and those pages say what they have to say of them.
 */
function videoLengths(): VersionLength[] {
    const { audioVocal, audioBacking } = appState.files;
    const pictures = tileTimelineDuration();
    if (!audioVocal || !audioBacking) {
        // One track, decoded for the waveform as the project was made or opened: the Full video plays it, and the
        // Backing video is the same pictures for as long.
        const song = audioVocal || audioBacking ? appState.audioBuffer : null;
        return song ? [versionLength('Full video', song.duration, pictures)] : [];
    }
    // Two tracks, decoded for the check of the two.
    const seconds = alignRunCurrent() ? alignRun.files!.seconds : undefined;
    if (!seconds) return [];
    const lengths = [versionLength('Full video', seconds.full, pictures)];
    // The Backing video plays the backing track where the correction in force puts it (alignedBacking).
    const held = alignView().held;
    lengths.push(versionLength('Backing video', held && alignmentMoves(held) ? placedSeconds(seconds.backing, held) : seconds.backing, pictures));
    // The Reduced vocal, once made and while it may be: the two tracks mixed, as long as the longer.
    const reduced = appState.versions ? reducedNow() : null;
    if (reduced && reduced.ok !== false) {
        const placed = placeMoves(reduced.place) ? placedSeconds(seconds.backing, reduced.place) : seconds.backing;
        lengths.push(versionLength('Reduced vocal video', Math.max(seconds.full, placed), pictures));
    }
    return lengths;
}

/** Say how long the video will be, and where its sound ends if pictures go on after it. */
function showVideoLength() {
    const note = document.getElementById('length-note')!;
    const tail = document.getElementById('length-tail')!;
    const words = lengthWords(videoLengths());
    note.textContent = words.length;
    tail.textContent = words.tail;
    tail.hidden = words.tail === '';
    tail.title = words.more;
}

async function renderVideo(mode: VersionKind) {
    if (!appState.files.audioVocal && !appState.files.audioBacking) { showExportMessage(exportMessage(new ExportFailure('no-song'))); return; }
    // The file's name says which version it is, and a Reduced vocal's level as the export starts. (A Reduced vocal that
    // may not be made is refused where its sound is made, reducedVocalSound, and told as any export's failure is.)
    const tag = fileTag(mode, appState.versions?.reducedVocal.voice);
    // A normal export renders the single scaffold stage currently previewed (full support when the stages are off).
    scaffoldRenderLevelOverride = null;
    // The stage previewed as the export starts is the one every frame draws and the name says, whatever happens
    // meanwhile (KD31): the rendered file bakes it in, so a stage-2 video must not be named as the full-support one.
    const stage = appState.scaffold.enabled ? (appState.scaffold.previewLevel || 0) : null;
    const stageTag = stage ? `_stage${stage}` : '';

    await runExport('Rendering video…', {}, async (ctx) => {
        const { buffer, dur } = await decodeForExport(mode);
        if (dur <= 0) throw new ExportFailure('nothing');
        const job = await renderJob({
            mode, stage, dur, audioBuffer: buffer, signal: ctx.signal,
            onProgress: ctx.progress,
        });
        downloadBlob(job.blob, `${projectFileBase()}${stageTag}${tag}.${job.ext}`);
        showSaveNote(savedVideoNote([job.ext]));
    });
}

/** The song an export plays, and how long its video runs: decoded in a context of its own, closed however it ends. */
async function decodeForExport(mode: VersionKind) {
    const probe = new AudioContext();
    try {
        return await exportAudioAndDuration(probe, mode);
    } finally {
        void probe.close().catch(() => undefined);
    }
}

/**
 * Hand a finished blob to the browser as a download, then release the URL. Only a whole file is ever handed over, so
 * an export that fails offers nothing. A browser that will not take it is named (B3.5): the export says it was not
 * saved.
 */
function downloadBlob(blob: Blob, filename: string) {
    let url: string;
    try {
        url = URL.createObjectURL(blob);
    } catch (e) {
        throw new ExportFailure('handover', e);
    }
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    a.click();
    // Give the download a moment to latch on before dropping the URL — the old
    // code never revoked at all, leaking the whole video for the session.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Everything an export shares (B3.5): the overlay and the lock, cancelling, and how it ends. However it ends, made,
 * cancelled or failed, the encoders and the recording have stopped and nothing partial is offered (a file is handed
 * over only once it is whole); the pictures held for it, the lock and the overlay are let go, and the focus is back
 * on the button it was asked from. A failure is then told in See Song's own message, saying what happened and what to
 * try (showExportMessage); a cancel says nothing. An export does not change the project, so it can be asked for
 * again at once.
 */
async function runExport(
    title: string,
    asked: ExportAsked,
    work: (ctx: { signal: AbortSignal; progress: (frac: number, eta?: string) => void }) => Promise<void>,
) {
    const signal = beginRenderUI(title);
    pausePreview();
    dom.sync.audio.currentTime = 0;
    const started = Date.now();
    const progress = (frac: number) => setRenderProgress(frac, etaText(Date.now() - started, frac));
    let failed: { error: unknown } | null = null;
    try {
        // Every picture it draws, made before the first frame: the steps', and the cards and pictures of the lanes.
        await Promise.all([...appState.symbols.map(prepareTile), lanePicturesReady()]);
        await work({ signal, progress });
    } catch (e) {
        // After Cancel, whatever the export met on its way out is not news.
        if (!(e instanceof RenderCancelled) && !signal.aborted) {
            console.error('[render] the export failed:', e);
            failed = { error: e };
        }
    } finally {
        endHiResRender();     // put the preview canvas back to its own size
        endRenderUI();
        // The per-stage override must never outlive the batch — leaked, it pins
        // the preview to the last exported stage and the stage buttons go dead.
        scaffoldRenderLevelOverride = null;
        if (!appState.preview.isPlaying) drawPreviewFrame(dom.sync.audio.currentTime || 0);
    }
    // Told once the page is the person's again: the message takes the focus, and OK gives it back to the button.
    if (failed) showExportMessage(exportMessage(failed.error, asked));
}

/**
 * A click beside a dialog, on its overlay, closes it, but the second click of a double click does not (a click's
 * `detail` counts them): the first click may have opened the dialog, and the second lands beside it (KD94). Pressing
 * beside it leaves the focus in the dialog.
 */
function closeOnClickBeside(overlay: HTMLElement, close: () => void) {
    overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) e.preventDefault();
    });
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay && e.detail < 2) close();
    });
}

/**
 * A dialog keeps the keys while it is open: Tab and Shift+Tab go round its own controls (its buttons, and a part of it
 * that scrolls), and Escape calls `escape`. Neither goes on to the page. Returns what lets the keys go again.
 */
function keepDialogKeys(content: HTMLElement, escape: () => void): () => void {
    const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            escape();
        } else if (e.key === 'Tab') {
            const stops = [...content.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
            const at = stops.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at === stops.length - 1 ? 0 : at + 1);
            e.preventDefault();
            e.stopPropagation();
            stops[next]?.focus();
        }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
}

/** Closes the export message that is open, if one is, without moving the focus. */
let closeExportMessage: (() => void) | null = null;

/**
 * Tell the person why a video was not made (B3.5): what happened, that no video was saved, and what to try. It is See
 * Song's own alert dialog, not the browser's pop-up, which a page can be stopped from showing and which says only
 * what the browser said: it opens with the focus on OK, keeps the keys while it is open, and OK or Escape closes it,
 * with the focus back where it was, on the export's button. One is open at a time.
 */
function showExportMessage(msg: ExportMessage) {
    closeExportMessage?.();
    const focused = document.activeElement;
    const before = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    const overlay = document.createElement('div');
    overlay.className = 'export-message-overlay';
    const content = document.createElement('div');
    content.id = 'export-message';
    content.className = 'warning-modal-content export-message';
    content.setAttribute('role', 'alertdialog');
    content.setAttribute('aria-modal', 'true');
    content.setAttribute('aria-labelledby', 'export-message-title');
    content.setAttribute('aria-describedby', 'export-message-body');
    const title = document.createElement('h3');
    title.id = 'export-message-title';
    title.className = 'warning-modal-title';
    title.textContent = msg.title;
    const body = document.createElement('div');
    body.id = 'export-message-body';
    body.className = 'warning-modal-body';
    const happened = document.createElement('p');
    happened.textContent = msg.happened;
    const tryThis = document.createElement('p');
    tryThis.textContent = msg.tryThis;
    body.append(happened, tryThis);
    const buttons = document.createElement('div');
    buttons.className = 'warning-modal-buttons';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'button';
    ok.style.margin = '0';
    ok.textContent = 'OK';
    buttons.appendChild(ok);
    content.append(title, body, buttons);
    overlay.appendChild(content);

    let letKeysGo = () => {};
    const close = (focusBack: boolean) => {
        if (!overlay.isConnected) return;
        letKeysGo();
        overlay.remove();
        if (closeExportMessage === shut) closeExportMessage = null;
        if (focusBack && before?.isConnected) before.focus();
    };
    const shut = () => close(false);
    ok.addEventListener('click', () => close(true));
    letKeysGo = keepDialogKeys(content, () => close(true));
    closeExportMessage = shut;
    document.body.appendChild(overlay);
    ok.focus();
}

/**
 * Render one video through MediaRecorder and resolve with the finished file.
 *
 * Real-time by construction: MediaRecorder samples a canvas stream as it is
 * painted, and the loop's clock is the audio hardware clock, so this can only
 * ever run at 1x. It is the way for browsers without WebCodecs, and for
 * machines where encoding frame by frame is slower than real time. Throws
 * RecorderUnavailable when this browser cannot record as it plays: no recorder
 * will start, or the sound will not.
 */
async function renderJobRealtime(opts: {
    mode: VersionKind;
    stage: number | null;          // scaffold stage to draw; null = whatever is previewed
    dur: number;
    audioBuffer: AudioBuffer | null;
    signal: AbortSignal;
    onProgress: (frac: number) => void;
}): Promise<{ blob: Blob; ext: VideoFileKind }> {
    // The recording is timed by this context's clock: one that never starts
    // would leave it waiting for good (KD65). Firefox on CI kept it suspended.
    // It is closed once, however the recording ends (KD93).
    const audioCtx = new AudioContext();
    try {
        if (!(await soundRuns(audioCtx))) {
            throw new RecorderUnavailable([`the sound would not start: its AudioContext stayed ${audioCtx.state}`], NO_SOUND);
        }
        // Every tile's picture at the size this video draws it (slice B2), made before the recording starts.
        beginHiResRender();
        await holdExportPictures(opts.dur);
        beginHiResRender();
        scaffoldRenderLevelOverride = opts.stage;
        return await recordAsItPlays(audioCtx, {
            dur: opts.dur,
            signal: opts.signal,
            // Start the audio only now, with the recorder running. Starting it before
            // the recorder existed left it running through the canvas resize,
            // captureStream and the (~40 ms) MediaRecorder constructor, so the
            // finished video lagged its own audio.
            startSound: (dest) => {
                if (!opts.audioBuffer) return;
                const s = audioCtx.createBufferSource();
                s.buffer = opts.audioBuffer; s.connect(dest); s.start(0);
            },
            draw: (t) => {
                drawPreviewFrame(t);
                opts.onProgress(t / opts.dur);
            },
        });
    } finally {
        void audioCtx.close().catch(() => undefined);
    }
}

/**
 * Record the canvas and the sound as they play, for `dur` seconds of the sound's clock, and resolve with the whole
 * file. `startSound` starts the sound once the recorder runs (given the moment the video starts, on that clock), and
 * `draw` paints each moment. However the recording ends, its canvas capture is let go. It stops at once, with nothing
 * offered, and rejects with what stopped it, when the recorder fails partway (its encoder: KD93's error, then its
 * stop), when a frame cannot be drawn, when Cancel is pressed, or when See Song is hidden: a hidden page draws nothing
 * while the sound goes on, so the video would stand still for as long as it was hidden (KD90). Throws
 * RecorderUnavailable when no recorder will start.
 */
function recordAsItPlays(audioCtx: AudioContext, opts: {
    dur: number;
    signal: AbortSignal;
    startSound: (dest: MediaStreamAudioDestinationNode, startT: number) => void;
    draw: (t: number) => void;
}): Promise<{ blob: Blob; ext: VideoFileKind }> {
    return new Promise((resolve, reject) => {
        // A page hidden as the recording would start would record its last picture and nothing else.
        if (document.hidden) { reject(new ExportFailure('hidden')); return; }
        const dest = audioCtx.createMediaStreamDestination();
        const canvasStream = dom.result.canvas.captureStream(30);
        const combined = new MediaStream([...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
        let ended = false;
        let recorder: MediaRecorder | null = null;
        const letGo = () => {
            ended = true;
            canvasStream.getTracks().forEach(t => t.stop());
            document.removeEventListener('visibilitychange', onVisibility);
        };
        const fail = (e: unknown) => {
            if (ended) return;
            letGo();
            if (recorder && recorder.state !== 'inactive') {
                try { recorder.stop(); } catch { /* it is stopping already: nothing it holds is used */ }
            }
            reject(e);
        };
        const onVisibility = () => { if (document.hidden) fail(new ExportFailure('hidden')); };
        try {
            recorder = openRecorder(combined);
        } catch (e) {
            // Nothing is recording: let go of the capture now, as a stopped recorder would (KD64).
            fail(e);
            return;
        }
        const started = recorder;
        const chunks: BlobPart[] = [];
        started.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
        // A mid-render encoder failure used to produce a silently truncated file. The browser fires the error and then
        // stops the recorder: the error is what is told, once.
        started.onerror = (e: any) => fail(new ExportFailure('stopped', e?.error ?? e));
        started.onstop = () => {
            if (ended) return;
            letGo();
            if (opts.signal.aborted) { reject(new RenderCancelled()); return; }
            const type = started.mimeType || 'video/webm';
            resolve({ blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' });
        };
        document.addEventListener('visibilitychange', onVisibility);

        const startT = audioCtx.currentTime;
        opts.startSound(dest, startT);
        const frame = () => {
            if (ended) return;
            if (opts.signal.aborted) { started.stop(); return; }
            const t = audioCtx.currentTime - startT;
            if (t >= opts.dur) { started.stop(); return; }
            try {
                opts.draw(t);
            } catch (e) {
                fail(e);
                return;
            }
            requestAnimationFrame(frame);
        };
        frame();
    });
}

// Whether encoding frame by frame beats real time, per export size and picture codec: measured once a session
// (chooseFastFormat). A size can be measured twice, once for each codec: H.264 and VP9 differ in speed.
const fastPathVerdicts = new Map<string, boolean>();
const verdictKey = (size: { w: number; h: number }, codec: string) => `${size.w}x${size.h} ${codec}`;
/**
 * The way a test pinned with forceExportPath: every export goes that way first, unmeasured. A fallback that learns
 * this browser cannot go that way lets go of the pin, so later exports take the way that works.
 */
let exportPathPin: 'fast' | 'realtime' | null = null;

/** The pictures' bitrate in each kind of file. */
function exportBitrateFor(kind: VideoFileKind): number {
    return exportBitrate(kind === 'mp4');
}

/**
 * Decide between the deterministic WebCodecs renderer and the real-time
 * MediaRecorder one — by measuring this machine, not by assuming. Returns the
 * file the fast path would make (MP4 or WebM: pickExportFormat), or null for the
 * real-time path.
 *
 * Encode speed varies enormously with hardware support: software VP9 measured
 * 2.85x real time at 720p but 0.81x at 1080p, i.e. SLOWER than simply recording
 * in real time. A machine with a hardware encoder flips that. Since there is no
 * way to ask, a short calibration burst answers it, and anything that does not
 * beat real time falls back. The export can therefore never come out slower
 * than it was before this existed.
 */
async function chooseFastFormat(size: { w: number; h: number }, sound: SoundShape | null, durationSec: number, signal: AbortSignal): Promise<ExportFormat | null> {
    if (exportPathPin === 'realtime') return null;
    let format: ExportFormat | null = null;
    try {
        if (hasWebCodecs()) format = await pickExportFormat(size, sound, exportBitrateFor);
    } catch (e) {
        console.warn('[render] could not ask the encoders, using the real-time path:', e);
        return null;
    }
    if (!format || exportPathPin === 'fast') return format;
    const key = verdictKey(size, format.video);
    let fast = fastPathVerdicts.get(key);
    if (fast === undefined) {
        try {
            // Calibrate on the real frames at the real size — the canvas is
            // already switched over by the caller.
            const msPerFrame = await calibrateEncoder({
                size, codec: format.video, bitrate: exportBitrateFor(format.kind), canvas: dom.result.canvas,
                drawFrame: (t) => drawPreviewFrame(t), durationSec, signal, hidden: () => document.hidden,
            });
            const realtimeBudget = 1000 / 30;   // one frame's worth of wall clock at 30fps
            // Require a clear margin, not a photo finish. Measurement carries
            // noise, and a path that only ties is not worth the risk when the
            // alternative is the one that has always worked.
            fast = msPerFrame < realtimeBudget * 0.7;
            console.info(`[render] ${key}: ${msPerFrame.toFixed(1)} ms/frame ` +
                `(~${(realtimeBudget / msPerFrame).toFixed(2)}x real time) → ` +
                (fast ? 'fast path' : 'falling back to real-time recording'));
        } catch (e) {
            // Cancel pressed while it measured ends the export here, and nothing is learnt of this machine (KD95).
            if (e instanceof FastRenderCancelled || signal.aborted) throw new RenderCancelled();
            console.warn('[render] calibration failed, using the real-time path:', e);
            fast = false;
        }
        fastPathVerdicts.set(key, fast);
    }
    return fast ? format : null;
}

/**
 * Render one video, choosing how. Every caller goes through here rather than
 * calling a renderer directly, so the choice is made in one place. `ext` is the
 * file's own kind: mp4 or webm, whichever way it was made.
 */
async function renderJob(opts: Parameters<typeof renderJobRealtime>[0]): Promise<{ blob: Blob; ext: VideoFileKind }> {
    const size = exportSize();
    const sound = opts.audioBuffer ? soundShape(opts.audioBuffer) : null;
    const restoreLevel = scaffoldRenderLevelOverride;

    // Switch the canvas to export size and select the stage BEFORE calibrating,
    // so the measurement draws exactly the frames the render will draw.
    beginHiResRender();
    scaffoldRenderLevelOverride = opts.stage;
    // Every tile's picture at the size this video draws it (slice B2), made before anything is drawn or timed.
    await holdExportPictures(opts.dur);
    let format = await chooseFastFormat(size, sound, opts.dur, opts.signal);
    if (!format) {
        scaffoldRenderLevelOverride = restoreLevel;
        try {
            return await renderJobRealtime(opts);
        } catch (e) {
            // This browser cannot record as it plays: no recorder, no format it
            // will start, or no sound (KD66). It may still encode frame by frame:
            // slower than real time here, which is why that was not chosen, but a
            // video. Later exports at this size go straight there.
            if (!(e instanceof RecorderUnavailable)) throw e;
            format = hasWebCodecs() ? await pickExportFormat(size, sound, exportBitrateFor).catch(() => null) : null;
            if (!format) throw e;
            console.warn(`[render] cannot record as it plays (${e.refused.join('; ')}); encoding frame by frame instead`);
            fastPathVerdicts.set(verdictKey(size, format.video), true);
            if (exportPathPin === 'realtime') exportPathPin = null;
            beginHiResRender();
            scaffoldRenderLevelOverride = opts.stage;
        }
    }

    try {
        const blob = await renderFast({
            size, format, fps: 30, durationSec: opts.dur, bitrate: exportBitrateFor(format.kind),
            canvas: dom.result.canvas,
            drawFrame: (t) => drawPreviewFrame(t),
            audioBuffer: opts.audioBuffer,
            onProgress: opts.onProgress,
            signal: opts.signal,
            hidden: () => document.hidden,
        });
        // Cancel pressed as its last steps ran (its sound put in, the file closed), which do not look at Cancel: the
        // video is not offered (KD96).
        if (opts.signal.aborted) throw new RenderCancelled();
        return { blob, ext: format.kind };
    } catch (e) {
        if (e instanceof FastRenderCancelled || opts.signal.aborted) throw new RenderCancelled();
        // A fast render that breaks should cost the teacher a slower export, not
        // the export. Take the proven path and stop offering the fast one.
        console.warn('[render] fast path failed, falling back to real-time recording:', e);
        fastPathVerdicts.set(verdictKey(size, format.video), false);
        if (exportPathPin === 'fast') exportPathPin = null;
        scaffoldRenderLevelOverride = restoreLevel;
        try {
            return await renderJobRealtime(opts);
        } catch (again) {
            // This browser cannot record as it plays either, so no way is left: what stopped the video is the encoder.
            if (again instanceof RecorderUnavailable) throw new ExportFailure('stopped', e);
            throw again;
        }
    }
}

// ---- Practice videos: one file per stage --------------------------------

/** Stages currently ticked in the export picker. 0 = full support. */
function selectedExportStages(): number[] {
    const picker = dom.scaffold.stagePicker;
    if (!picker) return [0];
    const boxes = [...picker.querySelectorAll('input[type=checkbox]')] as HTMLInputElement[];
    return boxes.filter(b => b.checked).map(b => Number(b.value));
}

function stageFileLabel(stage: number): string {
    return stage === 0 ? 'Full support' : `Stage ${stage}`;
}

// Build the tick-boxes for which stages get their own video, and keep the note
// underneath honest about what pressing the button will produce.
function renderStagePicker() {
    const picker = dom.scaffold.stagePicker;
    if (!picker) return;
    const sc = appState.scaffold;
    const previous = new Map<number, boolean>();
    (([...picker.querySelectorAll('input[type=checkbox]')] as HTMLInputElement[]))
        .forEach(b => previous.set(Number(b.value), b.checked));

    picker.innerHTML = '';
    for (let n = 0; n <= sc.levelCount; n++) {
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = String(n);
        box.checked = previous.has(n) ? !!previous.get(n) : true;   // everything on by default
        box.addEventListener('change', updateStageExportNote);
        label.appendChild(box);
        label.appendChild(document.createTextNode(stageFileLabel(n)));
        picker.appendChild(label);
    }
    updateStageExportNote();
}

function updateStageExportNote() {
    const note = dom.scaffold.stageExportNote;
    const btn = dom.scaffold.btnExportStages as HTMLButtonElement | null;
    if (!note) return;
    const stages = selectedExportStages();
    if (btn) btn.disabled = stages.length === 0;
    if (stages.length === 0) {
        note.textContent = 'Tick at least one stage to export.';
        return;
    }
    const each = Math.round(tileTimelineDuration());
    const mins = Math.max(1, Math.round((stages.length * each) / 60));
    note.textContent = stages.length === 1
        ? `One video: “${projectFileBase()} - ${stageFileLabel(stages[0])}”.`
        : `${stages.length} videos in a single ZIP — ${stages.map(stageFileLabel).join(', ')}. Each is the full song, so allow roughly ${mins} min.`;
    // A batch with no assignments renders N identical videos — say so up front.
    if (appState.scaffold.enabled && !appState.symbols.some(sy => sy.removalLevel)) {
        note.textContent += ' ⚠️ No tiles are assigned to any stage yet, so every video would look the same — assign tiles at the Synchronize step first.';
    }
}

/**
 * Render each ticked stage to its own video. A single long video means hunting
 * for a timestamp mid-lesson; one file per stage is one you press play on.
 * More than one file comes back as a ZIP so it is still a single download.
 */
async function renderStageVideos() {
    if (!appState.files.audioVocal && !appState.files.audioBacking) { showExportMessage(exportMessage(new ExportFailure('no-song'))); return; }
    const stages = selectedExportStages();
    if (!stages.length) { showExportMessage(exportMessage(new ExportFailure('no-stage'))); return; }

    await runExport('Rendering practice videos…', { videos: stages.length }, async (ctx) => {
        const { buffer, dur } = await decodeForExport('full');
        if (dur <= 0) throw new ExportFailure('nothing');

        const files: { name: string; blob: Blob; kind: VideoFileKind }[] = [];
        for (let i = 0; i < stages.length; i++) {
            const stage = stages[i];
            renderStep(`Rendering ${stageFileLabel(stage)} (${i + 1} of ${stages.length})…`);
            const job = await renderJob({
                mode: 'full', stage, dur, audioBuffer: buffer, signal: ctx.signal,
                // Each stage is one slice of the whole batch's progress.
                onProgress: (f) => ctx.progress((i + f) / stages.length),
            });
            files.push({ name: `${projectFileBase()} - ${stageFileLabel(stage)}.${job.ext}`, blob: job.blob, kind: job.ext });
        }

        if (files.length === 1) {
            downloadBlob(files[0].blob, files[0].name);
            showSaveNote(savedVideoNote([files[0].kind]));
            return;
        }
        renderStep('Packaging the videos…');
        const { default: JSZip } = await import("jszip");
        const zip = new JSZip();
        // STORE, not DEFLATE: video is already compressed, so deflating it is a
        // long pass over hundreds of megabytes that saves nothing.
        files.forEach(f => zip.file(f.name, f.blob, { compression: 'STORE' }));
        let bundle: Blob;
        try {
            bundle = await zip.generateAsync({ type: 'blob', compression: 'STORE' },
                (m) => setRenderProgress(m.percent / 100, 'Packaging…'));
        } catch (e) {
            // The videos are made, but they are read back to be packed, and that can fail (a disk that is full).
            throw new ExportFailure('storage', e);
        }
        // Cancel pressed while they were packed: they are not offered (KD96). The packing cannot be stopped partway.
        if (ctx.signal.aborted) throw new RenderCancelled();
        downloadBlob(bundle, `${projectFileBase()} - practice videos.zip`);
        showSaveNote(savedVideoNote(files.map(f => f.kind)));
    });
}

// A filesystem-safe base for download names, derived from the project/song name
// so exports and saves match what the teacher called the project.
function projectFileBase(): string {
    return (appState.songTitle || '')
        .replace(/[^a-zA-Z0-9-_]+/g, '_')
        .replace(/^_+|_+$/g, '')
        || 'see-song';
}

// Bitrate for the chosen export size. The old flat 1.6/2.5 Mbps was tuned for a
// 640x360 frame; spending the same bits on 4x (720p) or 9x (1080p) the pixels
// would make a bigger export look WORSE than the small one. Scaled by pixel
// count with a 0.75 exponent rather than linearly, because codecs get more
// efficient at higher resolutions and this content is mostly flat colour.
function exportBitrate(isMp4: boolean): number {
    const base = isMp4 ? 2500000 : 1600000;
    const size = exportSize();
    const ratio = (size.w * size.h) / (PREVIEW_SIZE.w * PREVIEW_SIZE.h);
    return Math.round(base * Math.pow(ratio, 0.75));
}

/**
 * A MediaRecorder for the export's stream, already started, in the first format
 * this browser will record it in: codec lists that name the sound's codec too,
 * then plain WebM and MP4, then the browser's own format (src/runtime/recorder.ts,
 * KD63). Throws RecorderUnavailable, whose message the person sees, when none
 * starts; what each format's refusal said goes to the console.
 */
function openRecorder(stream: MediaStream): MediaRecorder {
    try {
        if (typeof MediaRecorder === 'undefined') throw new RecorderUnavailable(['this browser has no MediaRecorder']);
        return startRecorder(stream, {
            withSound: stream.getAudioTracks().length > 0,
            bitrateFor: (format) => exportBitrate(format.includes('mp4')),
            api: {
                isTypeSupported: (format) => MediaRecorder.isTypeSupported(format),
                create: (s, options) => new MediaRecorder(s, options),
            },
        }).recorder;
    } catch (e) {
        if (e instanceof RecorderUnavailable) console.warn('[render] no recorder would start:', e.refused.join('; '));
        throw e;
    }
}

// A between-sections title card for the progressive practice video.
function drawScaffoldTitleCard(ctx: CanvasRenderingContext2D, w: number, h: number, level: number, progress: number) {
    const cfg = appState.styleConfig;
    ctx.save();
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(0, 0, w, h);
    // Ease in, hold, ease out across the card's lifetime (a plain card under Reduce animation).
    const fade = reduceAnimation() ? 1 : Math.min(1, Math.min(progress, 1 - progress) * 6 + 0.15);
    note(`stage card ${level}`);
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const k = frameScale(ctx);
    ctx.fillStyle = '#333';
    ctx.font = `bold ${40 * k}px sans-serif`;
    ctx.fillText(level === 0 ? 'Full support' : `Stage ${level}`, w / 2, h / 2 - 18 * k);
    ctx.font = `${20 * k}px sans-serif`;
    ctx.fillStyle = '#666';
    // Name what actually changes at this level, so a class watching the video
    // knows what to expect before the song restarts.
    const sub = level === 0
        ? 'All symbols visible'
        : 'Some tiles now show ' + SCAFFOLD_MODE_LABELS[levelMaskMode(appState.scaffold.levelModes, level)].says;
    ctx.fillText(sub, w / 2, h / 2 + 26 * k);
    ctx.restore();
}

// Progressive practice export: one continuous video that plays the song at full
// support, then repeats it once per configured level with masking cumulative to
// that level. Each performance is preceded by a short title card and restarts
// the audio from the beginning. Reuses drawPreviewFrame per section (so rounds,
// canons, count-ins and the sheet mode all keep working) by overriding the
// scaffold render level for that section only — no app state is duplicated.
async function renderProgressiveVideo() {
    if (!appState.scaffold.enabled) return renderVideo('full');
    if (!appState.files.audioVocal && !appState.files.audioBacking) {
        showExportMessage(exportMessage(new ExportFailure('no-song'), { continuous: true }));
        return;
    }
    // Real-time by necessity (one continuous MediaRecorder take across the
    // stages), but on the shared overlay: live bar, ETA text and a Cancel that
    // actually stops it — this used to drive the overlay by hand, so Cancel
    // said "Cancelling…" forever and an encoder error hung the screen. It ends as every other export does (runExport):
    // its file is handed over only once it is whole, and a failure, the browser not taking the file among them, is
    // told (KD91).
    await runExport('Rendering the progressive practice video…', { continuous: true }, async (ctx) => {
        const { blob, ext } = await recordProgressive(ctx.signal);
        downloadBlob(blob, `${projectFileBase()}_progressive.${ext}`);
        showSaveNote(savedVideoNote([ext]));
    });
}

/** Record the progressive practice video and resolve with the whole file: the song at full support, then once a stage. */
async function recordProgressive(signal: AbortSignal): Promise<{ blob: Blob; ext: VideoFileKind }> {
    // The video is timed by this context's clock. It is closed once, however the video ends.
    const audioCtx = new AudioContext();
    try {
        const levels: number[] = [];
        for (let n = 0; n <= appState.scaffold.levelCount; n++) levels.push(n);

        const track = appState.files.audioVocal || appState.files.audioBacking;
        let buffer: AudioBuffer | null = null;
        if (track) {
            // A song that cannot be read stops the video: made without it, the practice video would be silent (KD92).
            try {
                buffer = await track.arrayBuffer().then(ab => audioCtx.decodeAudioData(ab));
            } catch (e) {
                throw new ExportFailure('decode', e);
            }
        }

        const perfDur = Math.max(buffer ? buffer.duration : 0, tileTimelineDuration());
        if (perfDur <= 0) throw new ExportFailure('nothing');

        const TITLE_DUR = 2.5;               // seconds per title card
        const sectionDur = TITLE_DUR + perfDur;
        const total = sectionDur * levels.length;

        const size = beginHiResRender();
        // Said at once as the export starts: the size adds nothing worth saying again.
        renderStep(`Rendering the progressive practice video at ${size.w}x${size.h}…`, false);
        // A clock that never starts would leave the video waiting for good (KD65). It has no other way to be made, so
        // it says so.
        if (!(await soundRuns(audioCtx))) {
            console.warn('[render] the sound would not start: its AudioContext stayed', audioCtx.state);
            throw new RecorderUnavailable([`the sound would not start: its AudioContext stayed ${audioCtx.state}`], NO_SOUND);
        }
        // Every tile's picture at the size this video draws it (slice B2): each stage draws the tiles at the same sizes.
        await holdExportPictures(perfDur);

        const started = Date.now();
        return await recordAsItPlays(audioCtx, {
            dur: total,
            signal,
            // One playback per section, each starting when its title card ends, and stopped before the next card so
            // the tracks don't bleed across.
            startSound: (dest, startT) => {
                if (!buffer) return;
                for (let i = 0; i < levels.length; i++) {
                    const when = startT + i * sectionDur + TITLE_DUR;
                    const src = audioCtx.createBufferSource();
                    src.buffer = buffer; src.connect(dest);
                    try { src.start(when); src.stop(when + perfDur + 0.05); } catch { /* ignore */ }
                }
            },
            draw: (t) => {
                const si = Math.min(levels.length - 1, Math.floor(t / sectionDur));
                const localT = t - si * sectionDur;
                const lvl = levels[si];
                if (localT < TITLE_DUR) {
                    scaffoldRenderLevelOverride = null;
                    drawScaffoldTitleCard(dom.result.canvas.getContext('2d')!, dom.result.canvas.width, dom.result.canvas.height, lvl, localT / TITLE_DUR);
                } else {
                    scaffoldRenderLevelOverride = lvl;      // mask cumulative to this level
                    drawPreviewFrame(localT - TITLE_DUR);   // audio for this section also starts at 0
                }
                const frac = t / total;
                const label = lvl === 0 ? 'Full support' : `Stage ${lvl}`;
                setRenderProgress(frac, `${label} · ` + etaText(Date.now() - started, frac));
            },
        });
    } finally {
        void audioCtx.close().catch(() => undefined);
    }
}

// --- Project Persistence & Manifest Export ---

function getBase64Image(img: HTMLImageElement | null): string {
    if (!img) return "";
    if (img.src.startsWith('data:')) return img.src;
    try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 200;
        canvas.height = img.naturalHeight || img.height || 200;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.drawImage(img, 0, 0);
            return canvas.toDataURL('image/png');
        }
    } catch (err) {
        console.warn("Failed to base64 encode custom image, falling back:", err);
    }
    return img.src;
}

interface SyncIssue {
    type: 'unsynced' | 'gap';
    tileIndex: number;
    message: string;
}

function getSyncIssues(): SyncIssue[] {
    const issues: SyncIssue[] = [];
    if (appState.mode === 'board') return issues; // No timing sync needed for static board mode
    if (appState.symbols.length === 0) return issues;

    appState.symbols.forEach((sym, idx) => {
        if (sym.startTime === 0 && sym.endTime === 0) {
            issues.push({
                type: 'unsynced',
                tileIndex: idx,
                message: `Tile has not been synchronized (has no timing data).`
            });
        }
    });

    for (let i = 0; i < appState.symbols.length - 1; i++) {
        const current = appState.symbols[i];
        const next = appState.symbols[i + 1];

        if ((current.startTime === 0 && current.endTime === 0) || (next.startTime === 0 && next.endTime === 0)) {
            continue;
        }

        const gap = next.startTime - current.endTime;
        if (gap > 0.05) {
            issues.push({
                type: 'gap',
                tileIndex: i,
                message: `Gap of ${gap.toFixed(2)}s detected after this tile.`
            });
        }
    }

    return issues;
}

function updateNavStripWarnings() {
    const container = dom.sync.navStrip;
    if (!container) return;

    const issues = getSyncIssues();
    const items = container.querySelectorAll('.nav-symbol-item');

    items.forEach((item, idx) => {
        item.classList.remove('warning-unsynced', 'warning-gap');
        const oldWarn = item.querySelector('.warn-badge');
        if (oldWarn) oldWarn.remove();
        const oldGap = item.querySelector('.gap-badge');
        if (oldGap) oldGap.remove();

        const hasUnsynced = issues.some(iss => iss.type === 'unsynced' && iss.tileIndex === idx);
        const hasGapAfter = issues.some(iss => iss.type === 'gap' && iss.tileIndex === idx);

        if (hasUnsynced) {
            item.classList.add('warning-unsynced');
            const warnBadge = document.createElement('div');
            warnBadge.className = 'warn-badge';
            warnBadge.innerHTML = '⚠️';
            warnBadge.title = 'Tile is un-synced (missing timing)';
            item.appendChild(warnBadge);
        } else if (hasGapAfter) {
            item.classList.add('warning-gap');
            const gapBadge = document.createElement('div');
            gapBadge.className = 'gap-badge';
            gapBadge.innerHTML = '⏱️';
            gapBadge.title = 'Gap exists after this tile';
            item.appendChild(gapBadge);
        }
    });
}

/**
 * Work that changes the project and has to finish before it is saved or exported: a made board's audio being made again
 * after a change on the Result view (src/workspace/make-board.ts). A video asked for meanwhile would be made from the
 * project as it was, or have it replaced part of the way through.
 */
const projectWork = new Set<Promise<unknown>>();
function holdExportsUntil(work: Promise<unknown>) {
    projectWork.add(work);
    work.catch(() => undefined).finally(() => projectWork.delete(work));
}
/** A save or export waiting for that work; Cancel drops it. */
let exportWaiting: AbortController | null = null;

/** Wait for the work under the export overlay, then go on with the save or export (asked again: there may be more by then). */
function exportWhenSettled(onConfirm: () => void, opts: ExportCheck) {
    if (exportWaiting) return;   // the overlay covers the buttons; a second click in the same moment starts nothing
    const waiting = exportWaiting = new AbortController();
    const { overlay, progress, progressText, progressBar, eta } = dom.rendering;
    renderStep('Making the audio again…', false);
    progressText.textContent = 'Your download starts as soon as it is ready.';
    // How long the audio takes is not known: the bar is empty and has no value until the export itself starts, which
    // writes its 0% afresh (setRenderProgress writes only a change).
    if (progressBar) (progressBar as HTMLElement).style.width = '0%';
    progress?.removeAttribute('aria-valuenow');
    _lastProgressPct = -1;
    if (eta) eta.textContent = '';
    overlay.style.display = 'flex';
    // Locked while it waits too: an edit now would change the project the audio is being made for.
    exportFrom = opts.from ?? null;
    lockPage();
    void Promise.allSettled([...projectWork]).then(() => {
        exportWaiting = null;
        overlay.style.display = 'none';
        unlockPage();
        if (!waiting.signal.aborted) confirmExport(onConfirm, opts);
    });
}

/**
 * What an export is, for the checks before it: a video shows the canon, so a voice left out of it is worth saying.
 * `from` is the control it was asked from, where the focus goes back once it ends.
 */
interface ExportCheck { video?: boolean; from?: HTMLElement }

/**
 * The canon's following voices that a video leaves out: the voices in use with no entry (KD71), while the canon is
 * on and shown (only the Conveyor shows it). 1 is Voice 2.
 */
function canonVoicesLeftOut(): number[] {
    const c = appState.styleConfig;
    if (!c.canonEnabled || c.presentationMode !== 'conveyor' || !appState.symbols.length) return [];
    const voices = Math.max(2, Math.min(4, c.canonVoices || 2));
    const out: number[] = [];
    for (let v = 1; v < voices; v++) if (!canonHasEntry(v)) out.push(v);
    return out;
}

/** Open the Result view's Canon settings with voice v chosen, ready for its entry to be tapped. */
function openCanonEntryPicker(v: number) {
    if (appState.currentView !== 'result-view') switchView('result-view');
    const panel = dom.result.settingsPanel as HTMLDetailsElement | null;
    if (panel) panel.open = true;
    chooseStyleGroup('drawer-canon');
    canonPickVoice = v;
    canonPhrasePicking = false;
    renderCanonVoiceButtons();
    refreshTriggerBadges();
}

function confirmExport(onConfirm: () => void, opts: ExportCheck = {}) {
    // One export at a time (KD30): the page is inert while one runs, and a click made some other way starts nothing.
    if (exportLocked()) return;
    if (projectWork.size > 0) { exportWhenSettled(onConfirm, opts); return; }
    const issues = getSyncIssues();
    const leftOut = opts.video ? canonVoicesLeftOut() : [];
    const go = () => {
        exportFrom = opts.from ?? null;   // an export takes it as it starts, before its first wait
        try { onConfirm(); } finally { exportFrom = null; }
    };
    if (issues.length === 0 && leftOut.length === 0) {
        go();
        return;
    }

    // One warning at a time: it has the keys while it is open, so only a click made some other way could ask again.
    if (document.getElementById('export-warning')) return;

    // Update highlights in navigation strip
    updateNavStripWarnings();

    // The warning is a dialog like the other confirmations (KD51): it takes the focus, on the safe choice, and keeps the
    // keys while it is open (Tab goes round its own controls; Escape closes it, as a click beside it does), so Enter
    // behind it cannot ask for a second one. Closed, it gives the focus back to the control the export was asked from.
    const before = opts.from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    // Create warning modal
    const overlay = document.createElement('div');
    overlay.className = 'warning-modal-overlay';

    const content = document.createElement('div');
    content.id = 'export-warning';
    content.className = 'warning-modal-content';
    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-modal', 'true');
    content.setAttribute('aria-labelledby', 'export-warning-title');
    content.setAttribute('aria-describedby', 'export-warning-body');

    const title = document.createElement('h3');
    title.id = 'export-warning-title';
    title.className = 'warning-modal-title';
    title.innerHTML = issues.length
        ? '⚠️ Export Warning: Sync Issues Detected'
        : `⚠️ Export Warning: ${leftOut.length === 1 ? 'A canon voice has' : 'Canon voices have'} no entry`;

    // A canon voice with no entry (KD71) sings nothing in the video: said with the sync issues, or on its own.
    const voiceNames = leftOut.map((v) => `Voice ${v + 1}`);
    const canonIntro = `<p>${voiceNames.length === 1 ? `${voiceNames[0]} of the canon has` : `${voiceNames.slice(0, -1).join(', ')} and ${voiceNames[voiceNames.length - 1]} of the canon have`} no entry, so the video leaves ${voiceNames.length === 1 ? 'it' : 'them'} out.</p>`;
    const body = document.createElement('div');
    body.id = 'export-warning-body';
    body.className = 'warning-modal-body';
    body.innerHTML = `
        ${issues.length ? `<p>You are about to export this project, but we detected <strong>${issues.length}</strong> synchronization issue(s). Reviewing and fixing these will ensure a seamless karaoke playback experience.</p>` : ''}
        ${leftOut.length ? canonIntro : ''}
        <div class="warning-issue-list">
            ${issues.map(iss => {
                const badge = iss.type === 'unsynced' ? '⚠️' : '⏱️';
                const typeClass = iss.type === 'unsynced' ? 'unsynced' : 'gap';
                const label = iss.type === 'unsynced' ? 'Un-synced Timing' : 'Time Gap';
                return `<div class="warning-issue-item ${typeClass}">${badge} <strong>Tile ${iss.tileIndex + 1} (${label}):</strong> ${iss.message}</div>`;
            }).join('')}
            ${leftOut.map((v) => `<div class="warning-issue-item canon">🎯 <strong>Voice ${v + 1} (No entry):</strong> choose Voice ${v + 1} in the Canon settings, then tap its tile in “Comes in at”.</div>`).join('')}
        </div>
        ${issues.length ? '<p style="font-size: 0.9rem; color: #5f6368;">Problematic tiles have been highlighted with red (missing timing) and yellow (time gaps) borders in the Step 3 synchronization timeline.</p>' : ''}
    `;

    const btnContainer = document.createElement('div');
    btnContainer.className = 'warning-modal-buttons';

    const btnFix = document.createElement('button');
    btnFix.className = 'button secondary';
    btnFix.style.margin = '0';
    btnFix.textContent = 'Go Back & Fix';

    const btnProceed = document.createElement('button');
    btnProceed.className = 'button';
    btnProceed.style.backgroundColor = '#ea4335';
    btnProceed.style.margin = '0';
    btnProceed.textContent = 'Export Anyway';

    let letKeysGo = () => {};
    const close = (focusBack: boolean) => {
        letKeysGo();
        overlay.remove();
        if (focusBack && before?.isConnected) before.focus();
    };
    btnFix.addEventListener('click', () => {
        if (!issues.length) {
            close(false);
            openCanonEntryPicker(leftOut[0]);
            // The keyboard lands on the voice chosen, beside the tiles that set its entry.
            const voice = dom.result.canonVoiceButtons?.children[leftOut[0] - 1] as HTMLElement | undefined;
            if (voice?.offsetParent) voice.focus();
            else if (before?.isConnected) before.focus();
            return;
        }
        close(false);
        switchView('sync-view');
        const firstIssue = issues[0];
        appState.interaction.selectedSyncIndex = firstIssue.tileIndex;
        selectTimelineTile(0);
        // The keyboard lands where the fixing starts: the first tile with an issue, in the strip under the timeline,
        // or, while the strip is hidden (nothing recorded yet), the button that starts the recording.
        const tile = dom.sync.navStrip.children[firstIssue.tileIndex] as HTMLElement | undefined;
        (tile?.offsetParent ? tile : dom.sync.btnRecord as HTMLElement).focus();
    });
    btnProceed.addEventListener('click', () => {
        // The focus goes back to the control that asked: a save stays there, and a video takes it while it is made
        // and gives it back when it ends.
        close(true);
        go();
    });

    btnContainer.appendChild(btnFix);
    btnContainer.appendChild(btnProceed);

    content.appendChild(title);
    content.appendChild(body);
    content.appendChild(btnContainer);
    overlay.appendChild(content);

    closeOnClickBeside(overlay, () => close(true));

    letKeysGo = keepDialogKeys(content, () => close(true));
    document.body.appendChild(overlay);
    // A list of issues too long for its box scrolls there, and the keyboard can reach it to scroll it.
    const list = body.querySelector<HTMLElement>('.warning-issue-list');
    if (list && list.scrollHeight - list.clientHeight > 1) {
        list.tabIndex = 0;
        list.setAttribute('role', 'region');
        list.setAttribute('aria-label', 'Issues found');
    }
    // The safe choice has the focus, so a stray Enter or Space exports nothing.
    btnFix.focus();
}

/**
 * Reusable confirmation dialog for destructive / irreversible actions.
 * Prevents an accidental click on a "Reset" / "Clear" / "Start Over" button
 * from wiping the user's work without warning.
 *
 * Behaviour tuned for safety + seamlessness:
 *  - The safe "Cancel" button is focused by default, so a stray Enter/Space
 *    key press never triggers the destructive action.
 *  - Escape and clicking the dim backdrop both cancel.
 *  - The dialog only appears when the caller decides there is work to lose,
 *    so it never gets in the way when there's nothing to protect.
 */
function showConfirm(opts: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
    onConfirm: () => void;
    /** The control that asked, where it may not have the focus: a browser that does not focus a link or button it is clicked on. */
    from?: HTMLElement | null;
    /** Called once the question is refused (its safe button, Escape, a click beside it), with the focus back where it was. */
    onCancel?: (asker: HTMLElement | null) => void;
    /** The safe answer is the main button, and the other the plain one: a question before work is left behind. */
    staying?: boolean;
}) {
    const overlay = document.createElement('div');
    overlay.className = 'warning-modal-overlay';

    const content = document.createElement('div');
    content.className = 'warning-modal-content';
    // Red accent for destructive actions, blue for neutral confirmations.
    content.style.borderTopColor = opts.danger === false ? '#4285f4' : '#ea4335';

    const title = document.createElement('h3');
    title.className = 'warning-modal-title';
    // A neutral confirmation's title in the theme's own title colour, as the newer dialogs have (the dark blue it had was
    // 1.4:1 on the dialog, unreadable); a destructive one keeps the stylesheet's red (KD69).
    if (opts.danger === false) title.style.color = 'var(--primary-text)';
    title.innerHTML = opts.title;

    const body = document.createElement('div');
    body.className = 'warning-modal-body';
    body.innerHTML = `<p>${opts.message}</p>`;

    const btnContainer = document.createElement('div');
    btnContainer.className = 'warning-modal-buttons';

    // What had the focus when the question was asked: the button or link that asked it. It has the focus again when the
    // dialog closes, however it closes, so a keyboard user goes on from where they were and not from the top of the page
    // (KD105). The action runs after that, and may move the focus itself.
    const asker = opts.from ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
    const close = () => {
        if (overlay.parentNode) document.body.removeChild(overlay);
        document.removeEventListener('keydown', onKey);
        if (asker && asker.isConnected) asker.focus({ preventScroll: true });
    };
    /** The question refused: closed, and whoever asked is told. */
    const cancel = () => {
        if (!overlay.parentNode) return;
        close();
        opts.onCancel?.(asker && asker.isConnected ? asker : null);
    };

    const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    };

    const btnCancel = document.createElement('button');
    btnCancel.className = opts.staying ? 'button' : 'button secondary';
    btnCancel.style.margin = '0';
    btnCancel.textContent = opts.cancelText || 'Cancel';
    btnCancel.addEventListener('click', cancel);

    const btnConfirm = document.createElement('button');
    btnConfirm.className = opts.staying ? 'button secondary' : 'button';
    btnConfirm.style.margin = '0';
    if (opts.danger !== false) btnConfirm.style.backgroundColor = '#ea4335';
    btnConfirm.textContent = opts.confirmText || 'Confirm';
    btnConfirm.addEventListener('click', () => {
        close();
        opts.onConfirm();
    });

    btnContainer.appendChild(btnCancel);
    btnContainer.appendChild(btnConfirm);
    content.appendChild(title);
    content.appendChild(body);
    content.appendChild(btnContainer);
    overlay.appendChild(content);

    closeOnClickBeside(overlay, cancel);

    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    // Focus the safe button so a stray Enter/Space can't destroy work.
    btnCancel.focus();
}

/** What the open project is made from, as a file lists it. */
interface ProjectSources {
    assets: AssetRecord[];
    audio: ModelAudio;
    names: SourceNames;
}

/**
 * What the open project is made from, ready for a save.
 *
 * - The songs: one the project already names stays as named. It is what the
 *   timings were recorded against, and a different song held since does not
 *   change that. A slot with none takes the song held for it.
 * - The records: one for each board and song the pages and tracks name, with the
 *   name the file had when it was imported where it is held now, else as the file
 *   this project came from listed it.
 * - The names the older format lists: the files held now, else those the file
 *   this project came from listed (so opening a project and saving it again does
 *   not lose them).
 */
async function collectSources(): Promise<ProjectSources> {
    const f = appState.files;
    const o = appState.origin;

    const audio: ModelAudio = { ...o.audio };
    if (!audio.full && f.audioVocal) audio.full = (await assetOfFile(f.audioVocal, 'audio'))?.id;
    if (!audio.backing && f.audioBacking) audio.backing = (await assetOfFile(f.audioBacking, 'audio'))?.id;
    if (!audio.full) delete audio.full;
    if (!audio.backing) delete audio.backing;

    const named = new Set<string>();
    appState.pages.forEach(page => { if (page.source) named.add(page.source.asset); });
    if (audio.full) named.add(audio.full);
    if (audio.backing) named.add(audio.backing);
    const assets: AssetRecord[] = [];
    for (const id of named) {
        const record = assetStore.record(id) ?? o.assets.find(r => r.id === id);
        if (record) assets.push({ ...record });
    }

    const names: SourceNames = {
        pdfName: f.pdf ? f.pdf.name : f.images.length > 0 ? '' : o.names.pdfName,
        imageNames: f.images.length > 0 ? f.images.map(file => file.name) : f.pdf ? [] : [...o.names.imageNames],
        audioVocalName: f.audioVocal ? f.audioVocal.name : o.names.audioVocalName,
        audioBackingName: f.audioBacking ? f.audioBacking.name : o.names.audioBackingName,
    };
    return { assets, audio, names };
}

/**
 * The open project as plain data: what a save is written from. Reading it gives
 * every tile and step its id first, so an id seen by one save is the id the next
 * save and every undo snapshot carry.
 */
function snapshotOfApp(sources: ProjectSources): AppSnapshot {
    ensureIds();
    return {
        title: appState.songTitle,
        mode: appState.mode,
        pages: appState.pages.map(page => ({
            width: page.width,
            height: page.height,
            ...(page.source ? { source: copySource(page.source) } : {}),
            legacySequence: [...page.sequence],
            tiles: page.symbols.map(s => ({
                id: s.id,
                x: s.x,
                y: s.y,
                width: s.width,
                height: s.height,
                ...(s.customImage ? { picture: getBase64Image(s.customImage) } : {}),
            })),
        })),
        steps: appState.globalSequence.map(s => ({ id: s.id, page: s.page, sym: s.sym, removalLevel: s.removalLevel })),
        // The actual recording lives on the flat list, the only place timings are
        // ever written. Each entry says which step and tile it was made from, so a
        // timing is saved with the step it was recorded for even when the list has
        // stopped matching the page (see src/project/state.ts).
        flat: appState.symbols.map(s => ({
            startTime: s.startTime,
            endTime: s.endTime,
            direction: s.direction,
            ...(s.occurrenceId ? { occurrence: s.occurrenceId } : {}),
            ...(s.id ? { tile: s.id } : {}),
        })),
        round: { start: appState.round.start, end: appState.round.end },
        settings: {
            style: appState.styleConfig,
            grid: appState.gridConfig,
            scaffold: appState.scaffold,
            latencyOffset: appState.interaction.latencyOffset,
            view: appState.currentView,
        },
        names: sources.names,
        ids: { ...appState.ids },
        assets: sources.assets,
        audio: sources.audio,
        ...(appState.origin.resources?.length ? { resources: appState.origin.resources } : {}),
        ...(appState.alignment ? { alignment: appState.alignment } : {}),
        ...(appState.versions ? { versions: appState.versions } : {}),
    };
}

/** The open project in the canonical model: the one definition of what it is, whatever way it is stored. */
function modelOfApp(sources: ProjectSources): ProjectModel {
    return buildModel(draftFromSnapshot(snapshotOfApp(sources))).model;
}

async function saveProjectJson() {
    if (appState.pages.length === 0) {
        alert("No active project to save.");
        return;
    }

    const sources = await collectSources();
    const file = serialize(modelOfApp(sources), { date: new Date().toISOString() });
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const fileName = `${projectFileBase()}_project.json`;
    saveAs(blob, fileName);
    // What the file does not hold, once a page: a project file names its board and songs but does not carry them.
    if (sources.assets.length > 0 && !savedJsonNoted) {
        savedJsonNoted = true;
        const names = sources.assets.map(a => a.name).filter((n): n is string => !!n);
        showSaveNote(`This file holds the project, not its board or songs${names.length > 0 ? ` (${nameList(names)})` : ''}. `
            + 'Keep those files with it, or use Save all to put everything in one file.');
    }
}

// --- Packages (.seesong): the project with its board and songs, in one file ---
//
// docs/project-format.md section 7; slice A+. A package holds `project.json` (what Save project writes) and every
// original the project refers to, exactly as it was added, so the project opens on another computer with nothing else.
// src/project/package.ts writes and checks it; this is the See Song end: Save all, and opening one through the same
// loader and host as a project file, with the package's board and songs held as if they had been dropped on the
// Upload view.

/** Whether this page has already said, after a Save project, what a project file does not hold. */
let savedJsonNoted = false;
let saveNoteTimer = 0;

/**
 * Where a note that stops nothing goes, from the top of the window: just under the app bar, below the Save buttons and
 * their labels, and clear of the view's own buttons along the foot of the window. Where the page has scrolled the bar
 * out of the window, as a phone's does to reach the video buttons, at the top of the window instead: the note is fixed
 * to the window, so under a bar above the window it would be out of sight.
 */
function underAppBar(): number {
    const bar = document.querySelector('.app-bar')?.getBoundingClientRect();
    return Math.max(8, Math.round((bar?.bottom ?? 0) + 8));
}

/** The notes that stop nothing, from the top down: what a save did, then the board work with its Cancel. */
const NOTES_UNDER_BAR = ['save-note', 'board-progress'];

/**
 * Put the notes that are up one under the other, the first just under the app bar, so none covers another. Called
 * whenever one shows or goes: a save note that came up while the board note was up used to go on top of it and hide
 * its Cancel (KD87), and one that goes lets the notes under it move up.
 */
function stackNotes() {
    let top = underAppBar();
    for (const id of NOTES_UNDER_BAR) {
        const note = document.getElementById(id);
        if (!note || note.hidden) continue;
        note.style.top = `${top}px`;
        top = Math.round(note.getBoundingClientRect().bottom + 8);
    }
}

/**
 * A short note under the app bar that stops nothing: it goes by itself after a while, or when closed. It says what a
 * saved file holds: a project file's missing board and songs, and a video's format (savedVideoNote, src/render.ts).
 * Screen readers are told it through the page's own status region (sayDone), not through the note: the note is added,
 * or shown again, with its words already in it, which is often not read out.
 */
function showSaveNote(text: string) {
    let note = document.getElementById('save-note');
    if (!note) {
        note = document.createElement('div');
        note.id = 'save-note';
        note.className = 'save-note';
        document.body.appendChild(note);
    }
    const el = note;
    el.replaceChildren();
    const p = document.createElement('p');
    p.textContent = text;
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'button secondary small';
    ok.textContent = 'OK';
    const hide = () => { el.hidden = true; stackNotes(); };
    ok.addEventListener('click', hide);
    el.append(p, ok);
    el.hidden = false;
    stackNotes();
    window.clearTimeout(saveNoteTimer);
    saveNoteTimer = window.setTimeout(hide, 12_000);
    sayDone(text);
}

let sayDoneTimer = 0;
/**
 * Say what a save or an export has done to screen readers, through a status region that is on the page from the start
 * (#saved-said): a region is read out when its words change, not when it is added or shown with them (B3.9). The words
 * go in a moment later, once an export has let the page go (a region behind its overlay is inert, and is not read), and
 * the same words said twice are read twice.
 */
function sayDone(text: string) {
    const region = document.getElementById('saved-said');
    if (!region) return;
    region.textContent = '';
    window.clearTimeout(sayDoneTimer);
    sayDoneTimer = window.setTimeout(() => { region.textContent = text; }, 150);
}

/** The originals these records name, with their bytes, and the records of any the app does not hold. */
async function heldOriginals(records: readonly AssetRecord[]): Promise<{ assets: PackageAsset[]; missing: AssetRecord[] }> {
    const assets: PackageAsset[] = [];
    const missing: AssetRecord[] = [];
    for (const r of records) {
        const held = assetStore.get(r.id);
        if (!held) { missing.push(r); continue; }
        const name = held.name ?? r.name;
        assets.push({ id: r.id, kind: r.kind, data: new Uint8Array(await held.data.arrayBuffer()), ...(name !== undefined ? { name } : {}) });
    }
    return { assets, missing };
}

/**
 * Save all: the project and every original it refers to, in one `.seesong` file. Never a package with a gap: if the
 * app does not hold one of them (the project was opened from a file and its board was never added), it says which,
 * and offers Save project instead.
 */
async function savePackage() {
    if (appState.pages.length === 0) {
        alert("No active project to save.");
        return;
    }
    const sources = await collectSources();
    const { assets, missing } = await heldOriginals(sources.assets);
    if (missing.length > 0) {
        const names = missing.map(r => r.name ?? `${r.kind} ${r.id.slice(7, 15)}…`);
        const are = missing.length === 1 ? 'is' : 'are';
        showConfirm({
            title: 'Not everything is here to save in one file',
            message: `${escapeHtml(capital(nameList(names)))} ${are} part of this project but ${are} not open in See Song, `
                + `so a package would not hold everything. Drop ${missing.length === 1 ? 'it' : 'them'} on the page first, or save the project on its own.`,
            confirmText: 'Save project only',
            cancelText: 'Cancel',
            danger: false,
            onConfirm: () => { void saveProjectJson(); },
        });
        return;
    }
    const date = new Date().toISOString();
    const project = new TextEncoder().encode(JSON.stringify(serialize(modelOfApp(sources), { date }), null, 2));
    let bytes: Uint8Array;
    try {
        bytes = await writePackage({ project, assets, extras: appState.origin.extras ?? [] }, { created: date, limits: packageLimits });
    } catch (err) {
        if (err instanceof PackageTooLarge) {
            // A package See Song would refuse to open is not written: it says why, and offers the project on its own.
            showConfirm({
                title: 'Too large to save in one file',
                message: `The project with its board and songs ${escapeHtml(err.phrase)}, so See Song could not open it again. `
                    + 'Save the project on its own, and keep its board and songs with it.',
                confirmText: 'Save project only',
                cancelText: 'Cancel',
                danger: false,
                onConfirm: () => { void saveProjectJson(); },
            });
            return;
        }
        console.error('Save all failed:', err);
        alert(`The project could not be saved in one file: ${err instanceof Error ? err.message : String(err)}`);
        return;
    }
    saveAs(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), `${projectFileBase()}${PACKAGE_EXTENSION}`);
}

/** While a package is checked and opened: what is happening, and a Cancel that works until the project opens. */
function showPackageProgress(name: string, onCancel: () => void) {
    const overlay = document.createElement('div');
    overlay.className = 'warning-modal-overlay';
    overlay.id = 'package-progress';
    const content = document.createElement('div');
    content.className = 'warning-modal-content';
    content.style.borderTopColor = '#4285f4';
    const title = document.createElement('h3');
    title.className = 'warning-modal-title';
    title.style.color = 'var(--primary-text)';
    title.textContent = `Opening ${name}`;
    const status = document.createElement('p');
    status.className = 'warning-modal-body';
    status.setAttribute('role', 'status');
    status.textContent = 'Checking the package…';
    const buttons = document.createElement('div');
    buttons.className = 'warning-modal-buttons';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button secondary';
    cancel.style.margin = '0';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
        cancel.disabled = true;
        status.textContent = 'Stopping…';
        onCancel();
    });
    buttons.appendChild(cancel);
    content.append(title, status, buttons);
    overlay.appendChild(content);
    document.body.appendChild(overlay);
    cancel.focus();
    return {
        checking(done: number, total: number) { status.textContent = `Checking the package: ${done} of ${total} files`; },
        opening() { status.textContent = 'Opening the project…'; },
        close() { overlay.remove(); },
    };
}

/** The report's parts, in the order they are shown, with their headings. */
const REPORT_PARTS = [
    ['restored', 'Restored'], ['repaired', 'Repaired'], ['missing', 'Missing'], ['notes', 'Notes'],
] as const satisfies readonly (readonly [Exclude<keyof LoadReport, 'title'>, string])[];

/**
 * Show what opening a project came to (the owner's review of 18 December: "Show what was restored, what was repaired
 * and what's missing"), and resolve once it is closed. A dialog, not an alert: its parts are headed and listed, it can
 * be read with a screen reader and the keyboard, and nothing it says is lost in one run of text. OK or Escape closes
 * it; a click beside it does not, so it is not lost by a stray click before it is read. The focus goes back to where
 * it was. A part with nothing in it is left out (what came back is never empty: it counts the steps).
 */
function showLoadReport(report: LoadReport): Promise<void> {
    return new Promise((resolve) => {
        const before = document.activeElement;
        const overlay = document.createElement('div');
        overlay.className = 'load-report-overlay';
        const content = document.createElement('div');
        content.id = 'load-report';
        content.className = 'warning-modal-content load-report';
        content.setAttribute('role', 'dialog');
        content.setAttribute('aria-modal', 'true');
        content.setAttribute('aria-labelledby', 'load-report-title');
        const title = document.createElement('h3');
        title.id = 'load-report-title';
        title.className = 'warning-modal-title';
        title.textContent = report.title;
        const body = document.createElement('div');
        body.className = 'warning-modal-body load-report-body';
        // The parts are the dialog's description, so a screen reader says what came back, what was repaired and what is
        // missing as the dialog opens, not only that the project is open (the owner, 19 December: no "unqualified
        // success"). Each heading and its list are named one by one: a part is a region named by its heading, and a
        // description that pointed at the parts would give only their names.
        const described: string[] = [];
        for (const [part, heading] of REPORT_PARTS) {
            const lines = report[part];
            if (lines.length === 0) continue;
            const section = document.createElement('section');
            section.dataset.part = part;
            section.setAttribute('aria-labelledby', `load-report-${part}`);
            const h = document.createElement('h4');
            h.id = `load-report-${part}`;
            h.textContent = heading;
            const list = document.createElement('ul');
            list.id = `load-report-${part}-lines`;
            described.push(h.id, list.id);
            for (const line of lines) {
                const item = document.createElement('li');
                item.textContent = line;
                list.appendChild(item);
            }
            section.append(h, list);
            body.appendChild(section);
        }
        content.setAttribute('aria-describedby', described.join(' '));
        const buttons = document.createElement('div');
        buttons.className = 'warning-modal-buttons';
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'button';
        ok.style.margin = '0';
        ok.textContent = 'OK';
        buttons.appendChild(ok);
        content.append(title, body, buttons);
        overlay.appendChild(content);

        const close = () => {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (before instanceof HTMLElement && before.isConnected) before.focus();
            resolve();
        };
        // The dialog keeps the keys while it is open: Tab goes round its own controls, and Escape closes it. Neither goes
        // on to the page. The question that can follow the report (whether to use a board) opens as it closes, while
        // the Escape that closed it is still on its way, and it closes on Escape too: let through, that one key would
        // answer it "Not now" before it was seen.
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
            } else if (e.key === 'Tab') {
                const stops = [...content.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
                const at = stops.indexOf(document.activeElement as HTMLElement);
                const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at === stops.length - 1 ? 0 : at + 1);
                e.preventDefault();
                e.stopPropagation();
                stops[next]?.focus();
            }
        };
        ok.addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(overlay);
        // A report too long for the window scrolls in its own box, which the keyboard can then reach and scroll. The two
        // heights are whole pixels, each rounded its own way: a report that fits can measure one pixel taller than its
        // box (348.375 px gives 349 and 348), so only more than that is too long.
        if (body.scrollHeight - body.clientHeight > 1) {
            body.tabIndex = 0;
            body.setAttribute('role', 'region');
            body.setAttribute('aria-labelledby', 'load-report-title');
        }
        ok.focus();
    });
}

/** The MIME type a package's original is given back as a file: from its name, else from what it is. */
function mimeOfOriginal(kind: AssetKind, name: string | undefined): string {
    const ext = (name ?? '').toLowerCase().split('.').pop() ?? '';
    const byExt: Record<string, string> = {
        pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
        wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac',
    };
    return byExt[ext] ?? (kind === 'pdf' ? 'application/pdf' : kind === 'image' ? 'image/png' : 'audio/wav');
}

/** The limits a package is held to (docs/project-format.md section 7.6); the tests lower them to try a package that is too large. */
let packageLimits: Readonly<PackageLimits> = PACKAGE_LIMITS;

/**
 * Lets the page draw and answer a click, then carries on. A posted message, not a timer: a timer may wait a second in
 * a tab in the background.
 */
function yieldToPage(): Promise<void> {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
        channel.port2.postMessage(null);
    });
}

/** Open a package: check it whole, then load its project with its board and songs. Nothing changes unless all of it opens. */
async function openPackageFile(file: File, mine: number) {
    const refuse = (message: string) =>
        alert(`The package ${file.name} was not opened. ${message} Nothing in your open project changed.`);
    const tooLarge = fileSizeProblem(file.size, packageLimits);
    if (tooLarge !== null) {
        refuse(tooLarge);
        return;
    }
    const stop = new AbortController();
    const progress = showPackageProgress(file.name, () => stop.abort());
    let progressOpen = true;
    const endProgress = () => { if (progressOpen) { progressOpen = false; progress.close(); } };
    try {
        let read: PackageRead;
        try {
            read = await readPackage(new Uint8Array(await file.arrayBuffer()), {
                limits: packageLimits,
                signal: stop.signal,
                onProgress: (done, total) => progress.checking(done, total),
                pause: yieldToPage,
            });
        } catch (err) {
            endProgress();
            refuse(`It could not be read (${err instanceof Error ? err.message : String(err)}).`);
            return;
        }
        if (read.ok === false) {
            endProgress();
            if (read.problem.code !== 'package.cancelled') refuse(read.problem.message);
            return;
        }
        progress.opening();

        // Its originals, checked in a store of their own, and given back as files: the board and the songs as the Upload
        // view holds them.
        // Each is copied once, into a file, which is also what the store holds: readPackage has already checked that
        // its bytes hash to its id, so they are not hashed again.
        const staging = new AssetStore();
        const filesById = new Map<string, { file: File; asset: StoredAsset }>();
        for (const a of read.contents.assets) {
            const name = a.name ?? `${a.id.slice(7, 19)}.${a.kind === 'pdf' ? 'pdf' : a.kind === 'image' ? 'png' : 'wav'}`;
            const file = new File([a.data as BlobPart], name, { type: mimeOfOriginal(a.kind, a.name) });
            const asset = staging.adopt({ id: a.id, kind: a.kind, size: file.size, data: file, mime: file.type, ...(a.name !== undefined ? { name: a.name } : {}) });
            filesById.set(a.id, { file, asset });
        }
        const extras = read.contents.extras;

        let slots: { pdf: File | null; images: File[]; audioVocal: File | null; audioBacking: File | null } | null = null;
        let cancelled = false;
        let dropped = false;
        const host: ProjectHost<PreparedProject> = {
            async prepare(model, loading) {
                const fileOf = (id: string | undefined) => (id ? filesById.get(id)?.file ?? null : null);
                // The board: its PDF, or its pictures in the order of the pages that first use them.
                const boards: File[] = [];
                for (const page of model.pages) {
                    const f = fileOf(page.source?.asset);
                    if (f && !boards.includes(f)) boards.push(f);
                }
                const pdf = boards.find(isPdfFile) ?? null;
                const images = pdf ? [] : boards.filter(isImageFile);
                // What the package does not hold is what the Upload view holds, as for a project file: a board held
                // there is offered, and a song held there is used. Adding a song there, then opening the package again,
                // is how the report says to bring one back. On a page for making boards a song held is used only where
                // it is the project's own (heldSongsFor).
                const ownBoard = pdf !== null || images.length > 0;
                const held = await heldSongsFor(model);
                slots = {
                    pdf: ownBoard ? pdf : appState.files.pdf,
                    images: ownBoard ? images : [...appState.files.images],
                    audioVocal: fileOf(model.audio?.full) ?? held.vocal,
                    audioBacking: fileOf(model.audio?.backing) ?? held.backing,
                };
                const c = await prepareProject(model, loading, slots.audioVocal || slots.audioBacking);
                if (extras.length > 0) c.origin.extras = extras.map(x => ({ ...x }));
                return makeVariant === null ? c : { ...c, songs: { vocal: slots.audioVocal, backing: slots.audioBacking } };
            },
            commit(candidate, loading) {
                if (stop.signal.aborted) { cancelled = true; return; }
                if (mine < latestOpened) { dropped = true; return; }
                latestOpened = mine;
                // The package's board and songs are held as if they had been dropped on the Upload view, and its
                // originals become the app's, already identified.
                const s = slots!;
                appState.files.pdf = s.pdf;
                appState.files.images = s.images;
                appState.files.audioVocal = s.audioVocal;
                appState.files.audioBacking = s.audioBacking;
                for (const { file: f, asset } of filesById.values()) {
                    const kept = assetStore.adopt(asset);
                    _fileAssets.set(f, Promise.resolve(kept));
                }
                seeSongHost.commit(candidate, loading);
            },
        };
        const outcome = await loadProject(read.contents.project, staging, host);
        endProgress();
        if (cancelled) return;
        if (dropped) {
            console.warn(`${file.name} was not opened: a project chosen after it is already open.`);
            return;
        }
        if (outcome.ok === false) {
            console.warn('Package refused:', outcome.stage, outcome.issues.map(i => i.message));
            alert(loadFailureMessage(outcome));
            return;
        }

        renderUploadedFilesList();
        checkReadyToStart();
        const opened = projectGeneration;
        const held = appState.mode === 'board' ? [] : heldBoardFiles();
        const board = held.length > 0 ? await tryBoard(held) : null;
        const song = appState.files.audioVocal || appState.files.audioBacking;
        const songs = await heldSongIds();
        if (projectGeneration !== opened) return;
        // What the package holds that the project does not name is said; what the project names that the package
        // does not hold is in the report already, as a picture or a song that is missing, with how to bring it back.
        const notes = read.notes.unused.length === 0 ? []
            : [`${read.notes.unused.length === 1 ? 'One file' : `${read.notes.unused.length} files`} in the package that the project does not use ${read.notes.unused.length === 1 ? 'was' : 'were'} left out.`];
        await reportOpened(outcome.issues, board, songs, madeAudio(song), notes);
    } finally {
        endProgress();
    }
}

function triggerProjectLoad() {
    if (dom.global && dom.global.inputLoad) {
        dom.global.inputLoad.click();
    }
}

// --- Loading a project ---
//
// A load has two steps (src/project/load.ts). PREPARE builds the whole project in
// memory (backdrops, decoded pictures, the flat list, the audio) and touches
// nothing that is open. COMMIT swaps it in, in one synchronous step. A file that
// cannot be loaded therefore changes nothing: not the open project, not its undo
// history, not its audio.

interface PreparedProject {
    songTitle: string;
    mode: string;
    styleConfig: typeof appState.styleConfig;
    gridConfig: typeof appState.gridConfig;
    scaffold: ScaffoldConfig;
    latencyOffset: number;
    /** The backing track's place against the full track, where the file holds one for its two tracks. */
    alignment: ModelAlignment | null;
    /** The Reduced vocal version, where the file holds one. */
    versions: ModelVersions | null;
    pages: ProjectPage[];
    globalSequence: SequenceStep[];
    round: { start: number; end: number };
    symbols: SymbolTile[];
    ids: { tile: number; occurrence: number };
    view: string;
    /** What the file says the project was made from. */
    origin: ProjectOrigin;
    /** The song it opens with, decoded; null when there is none. */
    audio: { file: File; buffer: AudioBuffer | null } | null;
    /**
     * On a page for making boards, the tracks it opens with (heldSongsFor): any other track held there is let go as it
     * opens. Absent on See Song, where the songs the Upload view holds are the person's, and stay.
     */
    songs?: { vocal: File | null; backing: File | null };
}

function decodeImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('the picture could not be read'));
        img.src = src;
    });
}

/**
 * What stands in for a picture the browser could not read: a plain card the size of
 * its tile, crossed like an empty picture frame, saying so.
 */
function missingPicture(width: number, height: number): Promise<HTMLImageElement> {
    const w = Math.max(16, Math.round(width)), h = Math.max(16, Math.round(height));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        const side = Math.min(w, h);
        const line = Math.max(2, Math.round(side * 0.025));
        ctx.fillStyle = '#eef1f6';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#8b97a8';
        ctx.lineWidth = line;
        ctx.setLineDash([line * 3, line * 2]);
        ctx.strokeRect(line / 2, line / 2, w - line, h - line);
        ctx.setLineDash([]);
        // The frame, crossed out.
        const fw = side * 0.42, fh = side * 0.32, fx = (w - fw) / 2, fy = h * 0.16;
        ctx.strokeRect(fx, fy, fw, fh);
        ctx.beginPath();
        ctx.moveTo(fx, fy); ctx.lineTo(fx + fw, fy + fh);
        ctx.moveTo(fx + fw, fy); ctx.lineTo(fx, fy + fh);
        ctx.stroke();
        ctx.fillStyle = '#4a5568';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.max(8, Math.round(side * 0.13))}px sans-serif`;
        ctx.fillText('Picture', w / 2, h * 0.64, w * 0.9);
        ctx.fillText('missing', w / 2, h * 0.64 + side * 0.16, w * 0.9);
    }
    return decodeImage(canvas.toDataURL());
}

/**
 * The tracks held now that the project `model` may open with. On See Song, the ones the Upload view holds: a project
 * file brings no songs, and its songs are added there. A page for making boards has no Upload view: a track held there
 * was made for the board before, or came in a package, so a project opens with it only where it is that project's own
 * recording of that track, by content. Any other was the board before's, and a board that took it played that board's
 * song, and had it in its videos and its saved file (KD100).
 */
async function heldSongsFor(model: ProjectModel): Promise<{ vocal: File | null; backing: File | null }> {
    const f = appState.files;
    if (makeVariant === null) return { vocal: f.audioVocal, backing: f.audioBacking };
    const own = async (file: File | null, id: string | undefined): Promise<File | null> =>
        (file && id && (await assetOfFile(file, 'audio'))?.id === id ? file : null);
    const [vocal, backing] = await Promise.all([own(f.audioVocal, model.audio?.full), own(f.audioBacking, model.audio?.backing)]);
    return { vocal, backing };
}

/**
 * Build a project from its model without touching the open one: pages with a plain backdrop and each tile's own
 * picture, the flat list with its timings, and the song wired to the players. `syncFile` is that song: for a project
 * file, the one held for it (heldSongsFor); for a package, the package's own, else the one held for it.
 */
async function prepareProject(model: ProjectModel, loading: LoadContext, syncFile: File | null): Promise<PreparedProject> {
    const draft = toDraft(model);

    // Pages: a plain backdrop, so work can continue without the original
    // board, and each tile's own picture, decoded. A page with no board behind it, whose every tile has a picture of its
    // own, misses nothing: it is the blank paper that it was made as (a board of cards).
    const pages: ProjectPage[] = [];
    for (let pi = 0; pi < draft.pages.length; pi++) {
        const pageData = draft.pages[pi];
        const canvas = document.createElement('canvas');
        canvas.width = pageData.width;
        canvas.height = pageData.height;
        const ctx = canvas.getContext('2d');
        const blank = !pageData.source && boardFilesOf(model, [pi]).length === 0 && pageData.tiles.every((t) => !!t.picture);
        if (ctx) {
            ctx.fillStyle = blank ? "white" : "#f5f5f5";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        if (ctx && !blank) {
            ctx.fillStyle = "#ccc";
            ctx.font = "16px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`Drop original background PDF or images`, canvas.width / 2, canvas.height / 2 - 20);
            ctx.fillText(`to recover the background visualization.`, canvas.width / 2, canvas.height / 2);
        }
        // A canvas the browser cannot hold (it differs: a phone's is far smaller than a
        // desktop's) gives nothing to draw, so a project saved elsewhere with a page that
        // size is refused here with the reason, and nothing is changed.
        const img = await decodeImage(canvas.toDataURL()).catch(() => {
            throw new Error(`page ${pi + 1} is ${pageData.width} × ${pageData.height} pixels, which this browser cannot draw`);
        });

        const symbols: SymbolTile[] = [];
        for (let si = 0; si < pageData.tiles.length; si++) {
            const t = pageData.tiles[si];
            let customImage: HTMLImageElement | null = null;
            if (t.picture) {
                try {
                    customImage = await decodeImage(t.picture);
                } catch {
                    // The tile keeps its place, its timing and its marks; a placeholder shows where its
                    // picture was, and the load says so (KD33).
                    customImage = await missingPicture(t.width, t.height);
                    loading.report(issueWarning(UNREADABLE_PICTURE, `pages[${pi}].symbols[${si}]`,
                        `The picture on tile ${si + 1} of page ${pi + 1} could not be read, so a placeholder was put there.`));
                }
            }
            symbols.push({
                ...(t.id ? { id: t.id } : {}),
                x: t.x, y: t.y, width: t.width, height: t.height,
                direction: "", startTime: 0, endTime: 0,
                customImage,
            });
        }
        pages.push({
            image: img,
            width: canvas.width,
            height: canvas.height,
            ...(pageData.source ? { source: copySource(pageData.source) } : {}),
            symbols,
            sequence: [...(pageData.legacySequence ?? [])],
        });
    }

    // The reading order, and the flat list built from it: one entry per step,
    // each carrying its own recorded timing. An order nobody set plays every
    // tile, page by page.
    const globalSequence: SequenceStep[] = draft.steps.map(st => ({
        ...(st.id ? { id: st.id } : {}),
        page: st.page,
        sym: st.sym,
        ...(st.removalLevel !== undefined ? { removalLevel: st.removalLevel } : {}),
    }));
    const order: SequenceStep[] = globalSequence.length > 0
        ? globalSequence
        : pages.flatMap((p, page) => p.symbols.map((_, sym) => ({ page, sym })));
    const symbols: SymbolTile[] = [];
    order.forEach((step, i) => {
        const entry = buildFlatSymbolFor(step, pages);
        if (!entry) return;
        entry.globalIndex = symbols.length;
        const timing = globalSequence.length > 0 ? draft.steps[i].timing : undefined;
        entry.startTime = timing?.start ?? 0;
        entry.endTime = timing?.end ?? 0;
        entry.direction = timing?.direction ?? '';
        symbols.push(entry);
    });

    // The song goes into the players, as the normal Create flow does; without it a resumed Sync or Result view
    // opens with a dead player and no waveform. A song that will not decode is not fatal: the project still opens.
    let audio: PreparedProject['audio'] = null;
    if (syncFile) {
        let buffer: AudioBuffer | null = null;
        try {
            const ctx = new AudioContext();
            buffer = await ctx.decodeAudioData(await syncFile.arrayBuffer());
            ctx.close();
        } catch (audioErr) {
            console.warn('Could not wire audio on project load:', audioErr);
            // Said, not left as a player with nothing to play (KD78).
            loading.report(issueWarning(UNREADABLE_SONG, 'audio', `"${syncFile.name}" could not be read as a song, so the project opens without sound.`));
        }
        audio = { file: syncFile, buffer };
    }

    return {
        songTitle: draft.title,
        mode: draft.mode,
        styleConfig: draft.settings.style,
        gridConfig: draft.settings.grid,
        scaffold: draft.settings.scaffold,
        latencyOffset: draft.settings.latencyOffset,
        alignment: draft.alignment ?? null,
        versions: draft.versions ?? null,
        pages,
        globalSequence,
        round: { start: draft.round.start, end: draft.round.end },
        symbols,
        ids: { tile: draft.ids!.tile, occurrence: draft.ids!.occurrence },
        view: draft.settings.view ?? '',
        origin: {
            assets: (draft.assets ?? []).map(a => ({ ...a })),
            audio: { ...(draft.audio ?? {}) },
            names: { ...draft.names, imageNames: [...draft.names.imageNames] },
            ...(draft.resources?.length ? { resources: JSON.parse(JSON.stringify(draft.resources)) } : {}),
        },
        audio,
    };
}

const seeSongHost: ProjectHost<PreparedProject> = {
    async prepare(model, loading) {
        const songs = await heldSongsFor(model);
        const c = await prepareProject(model, loading, songs.vocal || songs.backing);
        return makeVariant === null ? c : { ...c, songs };
    },
    commit(c, loading) {
        makeActive = makeVariant !== null;   // a project that opens replaces a board being made, except in a version of the app that is for making boards
        projectGeneration++;
        forgetTilePictures();
        dom.errorBox.style.display = 'none';      // a message about something that did not open is not about this project
        appState.songTitle = c.songTitle;
        if (dom.upload.titleInput) {
            (dom.upload.titleInput as HTMLInputElement).value = appState.songTitle;
        }
        appState.mode = c.mode;
        // The file's settings replace the open ones; a setting the file lacks has
        // already taken its default in the model, not the open project's value.
        appState.styleConfig = c.styleConfig;
        appState.gridConfig = c.gridConfig;
        appState.scaffold = c.scaffold;
        clearMaskColorCache();       // fresh board: drop stale detected colours
        scaffoldLastTile = -1;       // the remembered tap belongs to the old project
        appState.interaction.latencyOffset = c.latencyOffset;
        syncLatencyControl();

        _thumbCache.clear();
        appState.pages = c.pages;
        appState.globalSequence = c.globalSequence;
        appState.round = c.round;
        appState.symbols = c.symbols;
        appState.ids = c.ids;
        appState.origin = c.origin;
        // The board is shown as it can be (shownMode), whatever presentation it was saved with: a tune written on the stave
        // as its sheet or in lanes, the lanes for nothing else. A video saved in lanes that cannot be shown in them is said
        // in the load report; a stave board saved in another presentation is from a build that could save it so.
        const saved = appState.styleConfig.presentationMode;
        const shown = shownMode(saved);
        if (shown !== saved) {
            appState.styleConfig.presentationMode = shown;
            appState.styleConfig.sheetMode = sheetModeOf(shown);
            if (isLanesStyle(saved)) {
                const why = lanesWay(saved)?.clause || 'which show a tune written on the stave in Notation, or a board of bells';
                loading.report(issueWarning('settings.value', 'styleConfig.presentationMode',
                    `The video was saved in ${PRESENTATION_NAMES[saved]}, ${why}, so it is shown in ${PRESENTATION_NAMES[shown]}.`));
            }
        }
        // The style controls show this project's style whatever view it opens on: a pick on the Sync view reads every
        // one of them, so controls left showing the last project's style gave it to this one (KD99). The canon's
        // entries are left as the file has them: the Result view clamps them to the tiles as it is set up.
        syncStyleControls(false);
        // What the last project had selected points at tiles and steps this one may not
        // have: a tile 9 that is not there makes the next press on the board throw.
        appState.interaction.selectedIndices.clear();
        appState.interaction.selectedSyncIndex = -1;
        updateToolbarUI();

        // Backup backgrounds
        (window as any)._originalPageBackgrounds = [...appState.pages];

        // Re-save history starting state
        alignmentToBegin = { held: c.alignment, fresh: false };   // a project that exists: nothing changes until the teacher applies it
        versionsToBegin = c.versions;
        beginHistory();

        // On a page for making boards it holds its own tracks only. Another track held there was the board before's: it is
        // let go, and the players with it, so this board's tracks are made again, as on a page that held none (KD100).
        // Set here, as it opens, not as it was prepared: a video made again meanwhile may have changed what is held.
        if (c.songs) {
            appState.files.audioVocal = c.songs.vocal;
            appState.files.audioBacking = c.songs.backing;
            renderUploadedFilesList();
            checkReadyToStart();
        }

        // This project's song for the waveform, or none: a song that could not be read leaves no waveform of the last
        // project's under this one's cues (KD82).
        appState.audioBuffer = c.audio?.buffer ?? null;
        if (c.audio) {
            const url = createLocalUrl(c.audio.file);
            dom.sync.audio.src = url;
            if (dom.order.audio) dom.order.audio.src = url;
        } else if (c.songs) {
            for (const player of [dom.sync.audio, dom.order.audio]) {
                if (!player) continue;
                player.removeAttribute('src');
                player.load();
            }
        }

        // Resume on the stage the project was saved at, so a fully-synced
        // project reopens at Sync/Result instead of always the first step.
        // Board mode only has the define stage; older files (no saved stage)
        // fall back to it too.
        appState.currentPageIndex = 0;
        const RESUMABLE = ['define-symbols-view', 'order-view', 'sync-view', 'result-view'];
        const targetView = (appState.mode !== 'board' && RESUMABLE.includes(c.view))
            ? c.view
            : 'define-symbols-view';
        switchView(targetView);
        madeOpened?.({ music: boardResourceOf(c.origin.resources), songs: c.audio !== null, view: targetView, again: openingAgain });
    },
};

/** What a person is told when a file could not be opened: the long-standing sentence, then why. */
function loadFailureMessage(outcome: Extract<LoadOutcome, { ok: false }>): string {
    const errors = outcome.issues.filter(i => i.level === 'error');
    if (errors.some(i => i.code === 'file.wrong-app')) return "Invalid project file. Must be a See Song project.";
    const why = errors.map(i => i.message).filter(Boolean);
    return "Failed to parse project file. Make sure it's a valid See Song project JSON."
        + (why.length > 0 ? `\n\n${why.join('\n')}` : '');
}

// --- Putting a project's pictures back ---
//
// A saved project keeps where its tiles are, not the artwork behind them, so one
// reopened without its board shows grey pages. The board comes back from files the
// person offers: held in the Upload view when the project is opened, or dropped on
// a project view afterwards. src/project/board.ts decides what a file may restore.
// A file whose contents are the board a project names (by SHA-256) is used at once.
// A file that only fits a project saved before boards were named by content is
// offered, and used only if the person says so. Every page is drawn before any is
// swapped in, so a board that cannot be drawn changes nothing.

const isPdfFile = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
const isImageFile = (f: File) => f.type.startsWith('image/');

/** The board the Upload view holds: its PDF, or its pictures in reading order. */
function heldBoardFiles(): File[] {
    const f = appState.files;
    return f.pdf ? [f.pdf] : [...f.images];
}

/** Moves on whenever a different project becomes the open one, so work that outlives a project can tell. */
let projectGeneration = 0;
/**
 * Projects begin in the order a person asks for them: a file chosen, Create, a blank
 * board. A project file is read, checked and built before it opens, which takes longer
 * for a big one, so a file chosen earlier can be ready after one chosen later has opened,
 * and it must not then open over it. `projectsBegun` numbers each request and
 * `latestOpened` is the number of the newest that has taken over: a file numbered below
 * it is dropped. Create and a blank board take over as they begin.
 */
let projectsBegun = 0;
let latestOpened = 0;

interface OfferedBoard extends BoardFile {
    file: File;
}

/** How big each page of a board file comes out, in pixels, as the app draws it. */
async function measureBoard(file: File, kind: 'pdf' | 'image'): Promise<BoardSize[]> {
    if (kind === 'image') {
        const url = URL.createObjectURL(file);
        try {
            const img = await loadBoardImage(file, url);
            return [{ width: img.naturalWidth, height: img.naturalHeight }];
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    const pdf = await openPdfFile(file);
    try {
        const sizes: BoardSize[] = [];
        for (let n = 1; n <= pdf.pageCount; n++) {
            const g = await pdf.geometry(n);
            // The canvas keeps the whole number of pixels pdf.js reports.
            sizes.push({ width: Math.trunc(g.width * PDF_PAGE_SCALE), height: Math.trunc(g.height * PDF_PAGE_SCALE) });
        }
        return sizes;
    } finally {
        await pdf.destroy();
    }
}

/** A file offered as the board, described for the matcher; null if its contents cannot be read. */
async function offeredBoard(file: File): Promise<OfferedBoard | null> {
    const kind = isPdfFile(file) ? 'pdf' : 'image';
    const asset = await assetOfFile(file, kind);
    if (!asset) return null;
    let sizes: Promise<BoardSize[]> | null = null;
    return {
        file, kind, asset: asset.id, name: file.name,
        pages: () => {
            if (!sizes) sizes = measureBoard(file, kind);
            return sizes;
        },
    };
}

/** What the matcher needs to know about the open project. */
function boardNeedsOfApp(): BoardNeeds {
    const o = appState.origin;
    const assets: AssetRecord[] = [];
    for (const page of appState.pages) {
        const id = page.source?.asset;
        if (!id || assets.some(r => r.id === id)) continue;
        // The name the board had when the project was made, else the name it is held under now.
        const record = o.assets.find(r => r.id === id) ?? assetStore.record(id);
        if (record) assets.push({ ...record });
    }
    return {
        mode: appState.mode,
        pages: appState.pages.map(p => ({ width: p.width, height: p.height, ...(p.source ? { source: p.source } : {}) })),
        assets,
        names: o.names,
    };
}

interface DrawnPage {
    image: HTMLImageElement;
    width: number;
    height: number;
}

/** Why board work that was stopped did not finish. Never shown: whoever stops it is told it stopped. */
const BOARD_STOPPED = 'the person stopped it';

/**
 * Draw the pages a plan names, from the files. Nothing is touched: this only makes pictures. Stops, by throwing,
 * before the next page once `signal` is aborted.
 */
async function drawBoardPages(plan: readonly BoardPagePlan[], boards: readonly OfferedBoard[], signal?: AbortSignal): Promise<Map<number, DrawnPage>> {
    const byAsset = new Map(boards.map(b => [b.asset, b] as const));
    const drawn = new Map<number, DrawnPage>();
    const readers = new Map<string, PdfReader>();
    try {
        for (const step of plan) {
            if (signal?.aborted) throw new Error(BOARD_STOPPED);
            const board = byAsset.get(step.asset);
            if (!board) throw new Error('A board file that was offered is no longer there.');
            if (board.kind === 'pdf') {
                let reader = readers.get(board.asset);
                if (!reader) {
                    reader = await openPdfFile(board.file);
                    readers.set(board.asset, reader);
                }
                drawn.set(step.page, await renderBoardPage(reader, step.sourcePage, step.pageBox));
            } else {
                const image = await loadBoardImage(board.file);
                drawn.set(step.page, { image, width: image.naturalWidth, height: image.naturalHeight });
            }
        }
    } finally {
        await Promise.all([...readers.values()].map(r => r.destroy().catch(() => undefined)));
    }
    return drawn;
}

/**
 * The picture a page takes from what was drawn for it: the drawing itself when it
 * is the page's size; or, when the app has grown the page downward for tiles added
 * past its end (ensurePageCanvasFits), the drawing at the top of a white page of
 * the page's size, as it was. Null if it does not fit.
 */
async function fitDrawnPage(drawn: DrawnPage, page: ProjectPage): Promise<HTMLImageElement | null> {
    if (drawn.width === page.width && drawn.height === page.height) return drawn.image;
    if (!boardFitsPage(drawn, page)) return null;
    const canvas = document.createElement('canvas');
    canvas.width = page.width;
    canvas.height = page.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(drawn.image, 0, 0);
    return decodeImage(canvas.toDataURL());
}

/**
 * Redraw the crop each flat tile of a page holds (the picture Order, Sync, the
 * preview and the exports show) from the page's picture as it is now. A tile with
 * a picture of its own keeps it.
 */
/** Redraw whatever the open stage shows from the app's state. */
function refreshActiveView() {
    if (appState.currentView === 'define-symbols-view') {
        resizeCanvas();
        drawCanvas();
        updateToolbarUI();
    } else if (appState.currentView === 'order-view') {
        setupOrderView();
    } else if (appState.currentView === 'sync-view') {
        setupSyncView();
    } else if (appState.currentView === 'result-view') {
        setupResultView();
    }
}

/** What putting pictures back did: the pages that took theirs, and those whose page the drawing did not fit. */
interface BoardRestore {
    restored: number[];
    unfit: number[];
}

/** Why pictures put back for a project that is no longer the open one are not swapped in. */
const OPENED_MEANWHILE = 'another project was opened while the pictures were being put back';

/** What to tell the person when putting the pictures back failed. Nothing was changed. */
const couldNotPutBack = (err: unknown) =>
    `The pictures could not be put back (${err instanceof Error ? err.message : String(err)}). Nothing was changed.`;

/**
 * What stops pictures being swapped in just now, or null. Swapping them in redraws the stage on show,
 * which would end a recording that has begun, and change the pictures an export is partway through.
 */
function swapBlockedBy(): string | null {
    if (appState.isRecordingSync) return 'recording started while the pictures were being drawn; finish it and drop the board again';
    if (renderAbort !== null) return 'an export started while the pictures were being drawn; wait for it to finish and drop the board again';
    return null;
}

/**
 * Draw the planned pages and, once every one is ready, swap them in as one step.
 * Throws, having changed nothing, if a page cannot be drawn, if the open project is
 * no longer the one `generation` was read from (the plan was made for that one), if
 * a recording or an export has begun meanwhile, or if `signal` stopped it. Not an
 * edit of the project, so it takes no undo step.
 */
async function restoreBoardPages(plan: readonly BoardPagePlan[], boards: readonly OfferedBoard[], generation: number, signal?: AbortSignal): Promise<BoardRestore> {
    const drawn = await drawBoardPages(plan, boards, signal);
    const fitted = new Map<number, HTMLImageElement>();
    const unfit: number[] = [];
    for (const step of plan) {
        const page = appState.pages[step.page];
        const d = drawn.get(step.page);
        const image = page && d ? await fitDrawnPage(d, page) : null;
        if (image) fitted.set(step.page, image);
        else unfit.push(step.page);
    }
    if (signal?.aborted) throw new Error(BOARD_STOPPED);
    if (generation !== projectGeneration) throw new Error(OPENED_MEANWHILE);
    const blocked = swapBlockedBy();
    if (blocked) throw new Error(blocked);

    // From here there is nothing to wait for: the swap is one step.
    const used = new Map(boards.map(b => [b.asset, b] as const));
    const backgrounds = (window as any)._originalPageBackgrounds;
    const restored: number[] = [];
    const names = appState.origin.names;
    const imageNames = Array.from({ length: appState.pages.length }, (_, i) => names.imageNames[i] ?? '');
    let pdfName: string | null = null;
    let usedImages = false;
    const replacedPictures = new Set<string>();   // the grey pages' names: their tiles' pictures are cut from the real ones now
    for (const step of plan) {
        const image = fitted.get(step.page);
        const page = appState.pages[step.page];
        if (!image || !page) continue;
        const was = pictureNames.peek(page.image);
        if (was) replacedPictures.add(was);
        page.image = image;
        page.source = { asset: step.asset, page: step.sourcePage, ...(step.pageBox ? { pageBox: { ...step.pageBox } } : {}) };
        if (backgrounds && backgrounds[step.page]) backgrounds[step.page].image = image;
        restored.push(step.page);
        const board = used.get(step.asset);
        if (board?.kind === 'pdf') pdfName = board.name;
        else if (board) { imageNames[step.page] = board.name; usedImages = true; }
    }
    if (restored.length > 0) {
        // The file names the project lists follow what it was last made from.
        if (pdfName !== null) appState.origin.names = { ...names, pdfName, imageNames: [] };
        else if (usedImages) appState.origin.names = { ...names, pdfName: '', imageNames };
        _thumbCache.clear();
        _bboxCache.clear();
        clearMaskColorCache();
        refreshActiveView();
        tileRasters.dropWhere((k) => replacedPictures.has(sourceOfKey(k)));
    }
    return { restored, unfit };
}

/** What offering board files came to. */
interface BoardOutcome {
    /** The pages that took their pictures, and the files those pictures came from. */
    restored: number[];
    names: string[];
    /** Pages the files offered are not the board of, and the files the project names for them. */
    left: number[];
    missing: string[];
    /** Pages whose picture could not be drawn from the file offered: the file's page is another size. */
    unfit: number[];
    /** Files offered that could not be read, when the others were judged without them. */
    skipped: string[];
    /** Why nothing was put back, in one sentence; null when something was, or the person stopped it. */
    problem: string | null;
    /** A fit that needs the person's yes: the files it would use, and `open` to ask. Nothing is applied until they give it. */
    ask?: { names: string[]; open: () => void };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What offering board files on a project view came to, as the person is told it: one paragraph each. */
function boardOutcomeNotes(o: BoardOutcome): string[] {
    const notes = o.skipped.length > 0 ? [skippedNote(o.skipped)] : [];
    if (o.problem) notes.push(o.problem);
    if (o.left.length > 0 || o.unfit.length > 0) {
        const parts: string[] = [];
        if (o.restored.length > 0) parts.push(`The pictures came back for ${pageList(o.restored)}.`);
        if (o.left.length > 0) {
            parts.push(`${capital(pageList(o.left))} still ${o.left.length === 1 ? 'needs' : 'need'} ${o.missing.length > 0 ? nameList(o.missing) : 'their board'}.`);
        }
        if (o.unfit.length > 0) {
            parts.push(`${capital(pageList(o.unfit))} could not be drawn from the file offered, because ${o.unfit.length === 1 ? 'its' : 'their'} size differs from the project's.`);
        }
        notes.push(parts.join(' '));
    }
    return notes;
}

/** How long board work may take before a note says what it is doing. Anything quicker would only make it flash. */
const BOARD_NOTE_DELAY = 300;

/**
 * The note that follows board work: what it is doing, and a Cancel. Like the save note, it stops nothing: the person
 * can go on working, and the app checks before it swaps the pictures in (restoreBoardPages). It goes under the save
 * note, whichever shows first, so neither hides the other (stackNotes).
 */
function showBoardNote(text: string, onCancel: () => void) {
    document.getElementById('board-progress')?.remove();
    const note = document.createElement('div');
    note.id = 'board-progress';
    note.className = 'save-note';
    const words = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = 'Putting the pictures back';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = text;
    words.append(title, status);
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button secondary small';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
        cancel.disabled = true;
        status.textContent = 'Stopping…';
        onCancel();
    });
    note.append(words, cancel);
    document.body.appendChild(note);
    stackNotes();
    return {
        say(next: string) { status.textContent = next; },
        close() { note.remove(); stackNotes(); },
    };
}

/** The latest board work begun. A new offer of a board, or Use it, stops it: the latest one wins (stopping work that has ended does nothing). */
let boardWork: AbortController | null = null;

/**
 * Begin board work (reading the files offered, checking their pages, drawing the pictures): stops any still going on,
 * and shows what this one is doing in a note with a Cancel once it has taken a moment. `end` takes the note away.
 */
function beginBoardWork() {
    boardWork?.abort();
    const stop = new AbortController();
    boardWork = stop;
    let text = '';
    let note: ReturnType<typeof showBoardNote> | null = null;
    const timer = window.setTimeout(() => { note = showBoardNote(text, () => stop.abort()); }, BOARD_NOTE_DELAY);
    return {
        signal: stop.signal,
        say(next: string) { text = next; note?.say(next); },
        end() {
            window.clearTimeout(timer);
            note?.close();
            note = null;
        },
    };
}

/** A file's name for the note, with which of how many it is when there are several: "a.pdf" (1 of 2). */
const nthOf = (name: string, before: number, total: number) => `"${name}"${total > 1 ? ` (${before + 1} of ${total})` : ''}`;

/** What `work` gives, or null as soon as `signal` is stopped, without waiting for it. */
function unlessStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T | null> {
    if (signal.aborted) return Promise.resolve(null);
    return new Promise<T | null>((resolve, reject) => {
        const stop = () => resolve(null);
        signal.addEventListener('abort', stop, { once: true });
        work.then(
            (value) => { signal.removeEventListener('abort', stop); resolve(value); },
            (err) => { signal.removeEventListener('abort', stop); reject(err); },
        );
    });
}

/** Offer files as the board of the open project. Never throws; says what happened, and nothing if it was stopped. */
async function tryBoard(files: File[]): Promise<BoardOutcome> {
    const work = beginBoardWork();
    try {
        return await offerBoard(files, work);
    } finally {
        work.end();
    }
}

async function offerBoard(files: File[], work: ReturnType<typeof beginBoardWork>): Promise<BoardOutcome> {
    // Which project the files were offered for. Everything below takes a moment (the files are read, then
    // measured, then drawn), and the plan is made for the project open now, so none of it may be applied to another.
    const generation = projectGeneration;
    const none = (problem: string | null = null, skipped: string[] = []): BoardOutcome =>
        ({ restored: [], names: [], left: [], missing: [], unfit: [], skipped, problem });
    const { signal } = work;
    // Each file is named by what it contains, one at a time. One that cannot be read is skipped, and said.
    const boards: OfferedBoard[] = [];
    const unreadable: string[] = [];
    for (const [i, file] of files.entries()) {
        work.say(`Opening ${nthOf(file.name, i, files.length)}…`);
        // A stop does not wait for a big file to be read through: the read is left to finish, and what it gives unused.
        const board = await unlessStopped(offeredBoard(file), signal);
        if (signal.aborted) return none();
        if (board) boards.push(board);
        else unreadable.push(file.name);
    }
    if (boards.length === 0) return none(noneReadable(unreadable));
    if (generation !== projectGeneration) return none(couldNotPutBack(new Error(OPENED_MEANWHILE)));
    let match: BoardMatch;
    try {
        match = await matchBoard(boardNeedsOfApp(), boards, {
            signal,
            onRead: (name, before, total) => work.say(`Checking the pages of ${nthOf(name, before, total)}…`),
        });
    } catch (err) {
        console.warn('Could not read the board that was offered:', err);
        return none(`${nameList(boards.map(b => b.name))} could not be read as a board, so no pictures were put back.`);
    }
    if (match.kind === 'cancelled') return none();
    if (generation !== projectGeneration) return none(couldNotPutBack(new Error(OPENED_MEANWHILE)));
    unreadable.push(...(match.skipped ?? []));
    if (match.kind === 'refused') {
        // Nothing offered could be read: one sentence says so, whichever step found it.
        return unreadable.length === files.length ? none(noneReadable(unreadable)) : none(match.reason, unreadable);
    }
    if (match.kind === 'provisional') {
        const fit = match;
        return { ...none(null, unreadable), ask: { names: fit.names, open: () => askAboutBoard(fit, boards, generation) } };
    }

    try {
        work.say('Drawing the pictures…');
        const r = await restoreBoardPages(match.pages, boards, generation, signal);
        const used = new Set(r.restored.map(i => appState.pages[i]?.source?.asset));
        return {
            restored: r.restored, names: boards.filter(b => used.has(b.asset)).map(b => b.name),
            left: match.left, missing: match.missing, unfit: r.unfit, skipped: unreadable, problem: null,
        };
    } catch (err) {
        if (signal.aborted) return none();
        console.warn('Could not put the pictures back:', err);
        return none(couldNotPutBack(err));
    }
}

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/**
 * A file fits a project saved before boards were named by content: say so, and
 * use it only if the person agrees. Declining changes nothing.
 */
function askAboutBoard(match: Extract<BoardMatch, { kind: 'provisional' }>, boards: readonly OfferedBoard[], generation: number) {
    const used = escapeHtml(nameList(match.names));
    const saved = match.saved && !match.sameName ? ` (${escapeHtml(nameList(match.saved.split(', ')))})` : '';
    // A page the app made taller than its board is the board's page with white below it, so only the widths are the same.
    const sizes = match.grown.length > 0 ? 'page widths' : 'page sizes';
    const several = match.names.length > 1;
    const fit = match.sameName
        ? `${used} ${several ? 'have' : 'has'} the same name, page count and ${sizes} as the board this project was saved with.`
        : `${used} ${several ? 'have' : 'has'} the same page count and ${sizes} as the board this project was saved with${saved}, but not the same name${several ? 's' : ''}.`;
    // Pictures are taken one per page in the order of their names, which is the one thing the person can still check here.
    const order = several ? ' They would go on the pages in that order, one for each.' : '';
    const one = match.grown.length === 1;
    const taller = match.grown.length === 0 ? ''
        : ` ${capital(pageList(match.grown))} of the project ${one ? 'is' : 'are'} taller than the file's ${one ? 'page' : 'pages'} `
            + `(the app makes a page taller when tiles are placed below its end), so ${one ? 'its picture' : 'their pictures'} will sit at the top of ${one ? 'a white page' : 'white pages'}.`;
    showConfirm({
        title: 'Use this board for the pictures?',
        message: `${fit}${order}${taller} This project was saved before boards were recognised by what they contain, so I can't be certain it is the same one. `
            + `If it isn't, the pictures won't match the tiles. Using it also makes the project remember ${several ? 'these files' : 'this file'} as its board when it is saved. `
            + `Nothing changes unless you choose Use it.`,
        confirmText: 'Use it',
        cancelText: 'Not now',
        danger: false,
        onConfirm: () => {
            const work = beginBoardWork();
            work.say('Drawing the pictures…');
            restoreBoardPages(match.pages, boards, generation, work.signal).then((r) => {
                work.end();
                if (r.unfit.length > 0) alert(`${capital(pageList(r.unfit))} could not be drawn from ${nameList(match.names)}, because its size differs from the project's.`);
            }, (err) => {
                work.end();
                if (work.signal.aborted) return;
                console.warn('Could not put the pictures back:', err);
                alert(couldNotPutBack(err));
            });
        },
    });
}

/**
 * Whether leaving the page would lose anything: a board with tiles on it, files chosen on the Upload view, or a board a
 * maker is writing on a page of its own (a tune on Notation's stave, whose music is kept with the project from its
 * first note and has no tiles until its video is made: KD103).
 */
function workOnPage(): boolean {
    // A part of a piece is in its piece still: only what has been done to it here since it came, or last went back.
    if (partOnPage !== null) return partOnPage.losing() !== null;
    const f = appState.files;
    return appState.pages.some(p => p.symbols.length > 0) || boardResourceOf(appState.origin.resources) !== undefined
        || !!(f.pdf || f.images.length > 0 || f.audioVocal || f.audioBacking);
}

/** When a yes to one of the page's own questions last let the page be left, and how long after it the browser asks nothing. */
let saidYes = -Infinity;
const JUST_SAID = 1500;
/** Leave the page, on a yes to its own question. (A yes to any other, as Clear asks one, is no yes to leaving.) */
function leaveNow(go: () => void) {
    saidYes = performance.now();
    go();
}
/**
 * A part of a piece that was changed here and not sent back goes with the page. The page's own ways out ask about it in the
 * page's words (leaveFor); the browser's own (its Back, the page loaded again, the tab shut) are asked about by the browser,
 * in its words. Not twice: what a yes to the page's own question does is let go.
 */
function asksToStay(e: BeforeUnloadEvent) {
    if (partOnPage === null || partOnPage.losing() === null || performance.now() - saidYes < JUST_SAID) return;
    e.preventDefault();
    e.returnValue = '';
}

/** What leaving the page costs, said before it is left with work on it. */
const LEAVE_MESSAGE = 'This closes the project open here. Anything you have not saved is lost: save it first with Save, or with Save all to keep its board and songs with it.';

/**
 * Go to another page, asking first where that closes work open here, as Start Over does. `name` is where the link
 * goes, as the question says it ("Go to Syllables?"); `title` and `confirm` word the question otherwise. `from` is the
 * link that asked: after Stay here it has the focus, and the next Tab from it goes back to the work.
 */
function leaveFor(href: string, name: string, words?: { title: string; confirm: string }, from?: HTMLElement | null) {
    if (!workOnPage()) { window.location.assign(href); return; }
    showConfirm({
        title: words?.title ?? `Go to ${escapeHtml(name)}?`,
        message: partOnPage === null ? LEAVE_MESSAGE : escapeHtml(partOnPage.losing() ?? ''),
        confirmText: words?.confirm ?? `Go to ${name}`,
        cancelText: 'Stay here',
        danger: false,   // the neutral dialog, whose title can be read (KD69 is the destructive one's)
        staying: true,
        onConfirm: () => leaveNow(() => window.location.assign(href)),
        from,
        onCancel: nextTabGoesToWork,
    });
}

/**
 * Where the work on show begins for a keyboard: the stave on Notation's Create, the cards on a board maker, and on any
 * other view its first control. A view marks the place with `data-work-start`: the control itself, or what holds it.
 */
function workStart(): HTMLElement | null {
    const view = document.getElementById(appState.currentView);
    if (!view) return null;
    const shown = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const usable = (el: HTMLElement) => shown(el) && el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]');
    const marked = [...view.querySelectorAll<HTMLElement>('[data-work-start]')].find(shown);
    if (marked && usable(marked)) return marked;
    return [...(marked ?? view).querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')].find(usable) ?? null;
}

/**
 * After Stay here the focus is on the control that asked, which is in the bar as often as not: the stave was 8 Tab
 * presses from it and a board's cards 23. So the next Tab from that control goes to the work (the owner, 22 December
 * 2026: "The next Tab should provide a predictable, accessible route back to the active editor"). That one key only,
 * and only while the focus has not been anywhere else: Shift+Tab and every other key do what they always do, and from
 * the work the page's own order goes on.
 */
function nextTabGoesToWork(asker: HTMLElement | null) {
    if (!asker || document.activeElement !== asker) return;
    const end = () => {
        asker.removeEventListener('keydown', onKey);
        document.removeEventListener('focusin', onFocus);
    };
    const onFocus = (e: FocusEvent) => { if (e.target !== asker) end(); };
    const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
        end();
        const start = workStart();
        if (!start || start === asker) return;
        e.preventDefault();
        start.focus();
    };
    asker.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
}

/**
 * The link a click follows to another page in this tab, or null: a click the browser keeps for itself (another button,
 * a modifier key, a new tab or window, a download) and a link to a place on this page are not leaving it. A place on
 * this page is this page's own address with a fragment (an empty one too: "#" is the top of the page). Without one the
 * browser loads the page afresh, which closes the work on it as surely as another page does, so that link asks.
 */
function leavingLink(e: MouseEvent): HTMLAnchorElement | null {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!a || a.hasAttribute('download') || (a.target !== '' && a.target !== '_self')) return null;
    let to: URL;
    try { to = new URL(a.href, location.href); } catch { return null; }
    if (to.protocol !== 'http:' && to.protocol !== 'https:') return null;
    const thisPage = to.origin === location.origin && to.pathname === location.pathname && to.search === location.search;
    if (thisPage && to.href.includes('#')) return null;
    return a;
}

/** Files dropped on a project view: the board of the open project, offered again. */
async function handleBoardDrop(dropped: File[]) {
    if (appState.pages.length === 0) return;
    if (appState.isRecordingSync) {
        alert('Finish recording before putting the pictures back.');
        return;
    }
    if (renderAbort !== null) {
        alert('Wait for the export to finish before putting the pictures back.');
        return;
    }
    const files = dropped.filter(f => isPdfFile(f) || isImageFile(f));
    if (files.length === 0) {
        alert("To bring this project's pictures back, drop its original board: the PDF, or the pictures.");
        return;
    }
    // Pictures go in reading order, as the Upload view takes them.
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const outcome = await tryBoard(files);
    const notes = boardOutcomeNotes(outcome);
    if (notes.length > 0) alert(notes.join('\n\n'));
    outcome.ask?.open();
}

/**
 * Where the open project's pictures stand once `board` has been offered (null: no board was held). Null for a
 * printable board, which has no board behind it.
 */
function pictureFacts(board: BoardOutcome | null): PictureFacts | null {
    if (appState.mode === 'board') return null;
    const model = boardNeedsOfApp();
    // A page takes its picture from the board, unless every tile on it carries its own and it names no board: then
    // there is nothing behind the tiles to miss.
    const needed = appState.pages.flatMap((p, i) => {
        const ownPictures = p.symbols.length > 0 && p.symbols.every(t => !!t.customImage);
        return ownPictures && !p.source && boardFilesOf(model, [i]).length === 0 ? [] : [i];
    });
    const restored = board?.restored ?? [];
    const unfit = board?.unfit ?? [];
    const left = needed.filter(i => !restored.includes(i) && !unfit.includes(i));
    return {
        needed, restored, from: board?.names ?? [], needs: boardFilesOf(model, left), unfit,
        ...(board?.ask ? { asking: board.ask.names } : {}),
        skipped: board?.skipped ?? [], problem: board?.problem ?? null,
    };
}

/** The songs held now, by content, track by track: null where none is held, or it could not be identified. */
async function heldSongIds(): Promise<Record<Track, string | null>> {
    const f = appState.files;
    const id = async (file: File | null): Promise<string | null> => (file ? (await assetOfFile(file, 'audio'))?.id ?? null : null);
    const [vocal, backing] = await Promise.all([id(f.audioVocal), id(f.audioBacking)]);
    return { vocal, backing };
}

/** Where the open project's songs stand, with the songs held as `ids` says. Null for a printable board, which has none. */
function songFacts(issues: readonly Issue[], ids: Record<Track, string | null>, made: SongFacts['made']): SongFacts | null {
    if (appState.mode === 'board') return null;
    const o = appState.origin;
    // The file a track was made with: by content where the project records it, else by the name it was saved with.
    const named = (id: string | undefined, saved: string): string | null =>
        id ? (o.assets.find(r => r.id === id)?.name ?? saved) : (saved || null);
    const f = appState.files;
    const own: string[] = [o.audio.full, o.audio.backing].filter((id): id is NonNullable<typeof id> => !!id);
    return {
        named: { vocal: named(o.audio.full, o.names.audioVocalName), backing: named(o.audio.backing, o.names.audioBackingName) },
        held: { vocal: f.audioVocal?.name ?? null, backing: f.audioBacking?.name ?? null },
        // The players were given the vocal track if one is held, else the backing track.
        unreadable: issues.some(i => i.code === UNREADABLE_SONG) ? (f.audioVocal ? 'vocal' : 'backing') : null,
        // Where the project names its songs by content, a track held that is neither of them is another recording.
        other: own.length === 0 ? [] : (['vocal', 'backing'] as const).filter(k => ids[k] !== null && !own.includes(ids[k]!)),
        mismatch: songNotice({ audio: o.audio, assets: o.assets }, f.audioVocal ? ids.vocal : ids.backing),
        made,
    };
}

/**
 * A board made from cards has no song file to add: its tracks are made from its music (format 0.2.1). Where it was
 * made, the maker makes them again at once; anywhere else, the place to do that is Create. Null where a song is held.
 */
function madeAudio(song: File | null): SongFacts['made'] {
    const made = boardResourceOf(appState.origin.resources);
    if (!made || song) return null;
    return makeVariant === made.set ? 'again' : 'create';
}

/**
 * Say what opening a project came to, then ask about a board that needs the person's yes: the report comes first, so
 * the question is about a project they have been told about.
 */
async function reportOpened(issues: readonly Issue[], board: BoardOutcome | null, songs: Record<Track, string | null>, made: SongFacts['made'], notes: string[] = []) {
    await showLoadReport(loadReport({
        title: appState.songTitle,
        steps: {
            mode: appState.mode,
            pages: appState.pages.length,
            tiles: appState.pages.reduce((n, p) => n + p.symbols.length, 0),
            steps: appState.symbols.length,
            timed: appState.symbols.filter(t => (t.startTime || 0) > 0 || (t.endTime || 0) > 0).length,
        },
        pictures: pictureFacts(board),
        songs: songFacts(issues, songs, made),
        issues,
        notes,
    }));
    board?.ask?.open();
}

async function handleProjectLoadFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    // Numbered as it is chosen. It takes over at its commit, and not if a project asked for
    // after it has taken over already (a file that failed to open has taken over nothing).
    const mine = ++projectsBegun;

    // A package or a project file is told by what it holds, not by its name: a package renamed .json opens, and so does
    // a project file renamed .seesong. Anything that is not a package is read as a project file, as it always was.
    let head = new Uint8Array(0);
    try { head = new Uint8Array(await file.slice(0, 64).arrayBuffer()); } catch { /* unreadable: the project-file path says so */ }
    if (sniffProjectFile(head) === 'package') {
        await openPackageFile(file, mine);
        return;
    }
    let dropped = false;
    const host: ProjectHost<PreparedProject> = {
        prepare: (model, loading) => seeSongHost.prepare(model, loading),
        commit(candidate, loading) {
            if (mine < latestOpened) { dropped = true; return; }
            latestOpened = mine;
            seeSongHost.commit(candidate, loading);
        },
    };

    let outcome: LoadOutcome;
    try {
        outcome = await loadProject(await file.text(), assetStore, host);
    } catch (err) {
        console.error("Load project failed:", err);
        alert("Failed to parse project file. Make sure it's a valid See Song project JSON.");
        return;
    }
    if (dropped) {
        console.warn(`${file.name} was not opened: a project chosen after it is already open.`);
        return;
    }
    if (outcome.ok === false) {
        console.warn("Load project refused:", outcome.stage, outcome.issues.map(i => i.message));
        alert(loadFailureMessage(outcome));
        return;
    }

    // What is held in the Upload view goes to work at once: the board puts the
    // pictures back, and the song is checked against the one the timings were
    // recorded against.
    const opened = projectGeneration;
    const held = appState.mode === 'board' ? [] : heldBoardFiles();   // a blank-page project has no board behind it
    const board = held.length > 0 ? await tryBoard(held) : null;
    const song = appState.files.audioVocal || appState.files.audioBacking;
    const songs = await heldSongIds();
    // A project opened while the board was being put back is the open one now, and says what it came to itself.
    if (projectGeneration !== opened) return;
    await reportOpened(outcome.issues, board, songs, madeAudio(song));
}

// --- Built-in sets ---
//
// A Rhythm set (`?set=<id>` in the address) is made in memory and goes in through the same door as a saved
// file: its two tracks sit where the Upload view holds a song, and the project is loaded by loadProject. The
// code that makes a set, and decides what to do when it cannot be opened, is a separate file, fetched only
// when the address asks for one, so See Song itself is no bigger for a teacher who never opens a set. What
// is here is only what that file cannot reach: the app's own slots, loader and Upload view.
const setDoor = (mine: number, again = false): SetDoor => ({
    files: appState.files,
    hold: (file) => { void assetOfFile(file, 'audio'); },
    refresh: () => { renderUploadedFilesList(); checkReadyToStart(); },
    // The loading view while a set is fetched and made, so nothing else can be started in the meantime; if it
    // cannot be opened the Upload view comes back (unless the person has gone somewhere else since).
    busy(message) {
        if (message !== null) { dom.loadingMessage.textContent = message; switchView('loading-view'); }
        else if (appState.currentView === 'loading-view') switchView('upload-view');
    },
    async load(json) {
        let dropped = false;
        const outcome = await loadProject({ json }, assetStore, {
            prepare: (model, loading) => seeSongHost.prepare(model, loading),
            commit(candidate, loading) {
                if (mine < latestOpened) { dropped = true; return; }
                latestOpened = mine;
                openingAgain = again;
                try { seeSongHost.commit(candidate, loading); } finally { openingAgain = false; }
            },
        });
        return { outcome, dropped };
    },
});

function exportProjectManifest() {
    if (appState.pages.length === 0) {
        alert("No active project to export manifest for.");
        return;
    }

    const songName = appState.songTitle || "Untitled Song";
    const dateStr = new Date().toLocaleString();
    const modeStr = appState.mode === 'board' ? "printable board" : "full-mix / backing-only";
    const sourceSheet = appState.files.pdf ? appState.files.pdf.name : appState.files.images.map(f => f.name).join(", ") || "None";
    const sourceAudio = appState.files.audioVocal ? appState.files.audioVocal.name : appState.files.audioBacking ? appState.files.audioBacking.name : "None";
    const numSymbols = appState.symbols.length;
    const syncMethod = appState.isRecordingSync ? "Manual Tapping" : "Loaded Timing / Draft Timeline";
    const appVersion = "v0.1.0";

    const manifestData = {
        title: "See Song Export Manifest",
        header: "See Song Export",
        songName: songName,
        date: dateStr,
        mode: modeStr,
        sourceSheetFilename: sourceSheet,
        sourceAudioFilename: sourceAudio,
        numberOfSymbols: numSymbols,
        syncMethod: syncMethod,
        estimatedProductionMethod: "Automated See Song Karaoke Renderer",
        previousManualMethodReference: "Manual PowerPoint timeline animation / video editor",
        appVersion: appVersion,
        credits: "Designed and built by George Bunn (Georgeharrybunn96@gmail.com)"
    };

    const blob = new Blob([JSON.stringify(manifestData, null, 2)], { type: 'application/json' });
    const fileName = `${projectFileBase()}_manifest.json`;
    saveAs(blob, fileName);
}

// --- Snapshot Undo/Redo Engine ---

// The pictures undo keeps (KD62). A snapshot names each tile's own picture by a short reference, and this registry
// holds the picture itself once, for as long as a snapshot names it. Snapshots used to hold each one as PNG text: a
// phone photo came to about 38 MB in every snapshot.
const undoPictures = new PictureRegistry<HTMLImageElement>();
const UNDO_PICTURE_FIELD = 'customImageRef';
function pictureRefOf(img: HTMLImageElement | null | undefined): string {
    return img ? undoPictures.refOf(img) : '';
}
/** Let go of the pictures no snapshot names any more; looked for only once the registry holds more than the project shows. */
function pruneUndoPictures(): void {
    const shown = new Set<HTMLImageElement>();
    for (const p of appState.pages) for (const s of p.symbols) if (s.customImage) shown.add(s.customImage);
    for (const s of appState.symbols) if (s.customImage) shown.add(s.customImage);
    if (undoPictures.size <= shown.size + 8) return;
    const keep = new Set<string>();
    for (const snapshot of undoStack) refsIn(snapshot, UNDO_PICTURE_FIELD, keep);
    for (const snapshot of redoStack) refsIn(snapshot, UNDO_PICTURE_FIELD, keep);
    undoPictures.retain(keep);
}

/**
 * A burst of nudges to one tile (an arrow key held down, the nudge buttons pressed in quick succession) is one undo
 * step: the project as the burst's last nudge left it. The step is kept once the nudges pause for 0.4 s, or at once
 * when a nudge moves another tile, Undo or Redo is pressed, or another edit takes a step. So an edit made before the
 * pause is a step after the burst's, not part of it, and an edit still under way when the pause comes (a direction
 * half typed) stays out of it (KD72).
 */
let pendingSnapshot: ReturnType<typeof setTimeout> | null = null;
let pendingState: string | null = null;   // the project as the burst's last nudge left it
let pendingTile = -1;                     // the tile the burst moves
function saveHistoryStateSoon(tile: number) {
    if (appState.isRecordingSync) return;
    if (pendingSnapshot !== null && pendingTile !== tile) flushPendingSnapshot();   // another tile's burst is a step of its own
    if (pendingSnapshot !== null) clearTimeout(pendingSnapshot);
    pendingState = projectSnapshot();
    pendingTile = tile;
    pendingSnapshot = setTimeout(flushPendingSnapshot, 400);
    updateUndoRedoUI();
}
/** Keep the step a burst of nudges is waiting on, now, as the burst left the project. */
function flushPendingSnapshot() {
    if (pendingSnapshot === null || pendingState === null) return;
    const state = pendingState;
    dropPendingSnapshot();
    pushSnapshot(state);
}
/** Forget a burst of nudges without keeping its step: the project it moved is being replaced. */
function dropPendingSnapshot() {
    if (pendingSnapshot !== null) clearTimeout(pendingSnapshot);
    pendingSnapshot = null;
    pendingState = null;
    pendingTile = -1;
}

/**
 * An edit made with a control, as it is let go: a slider released, a switch or a list set, a field left. Not during a
 * recording, whose own snapshots stand either side of it, nor before there is a project. An event that changed
 * nothing takes no step (saveHistoryState keeps only a snapshot that differs).
 */
function commitEdit() {
    if (appState.isRecordingSync || appState.pages.length === 0) return;
    saveHistoryState();
}

/** Keep the project as it is now as an undo step, after the step a burst of nudges is still waiting on (KD72). */
function saveHistoryState() {
    flushPendingSnapshot();
    pushSnapshot(projectSnapshot());
}

/** The project as an undo step holds it: tiles, order, timings, round and settings, each picture by reference (KD62). */
function projectSnapshot(): string {
    ensureIds();   // a snapshot is how an id comes back after undo, so it must hold every id
    const pagesData = appState.pages.map(p => {
        return {
            width: p.width,
            height: p.height,
            symbols: p.symbols.map(s => {
                return {
                    id: s.id,
                    x: s.x,
                    y: s.y,
                    width: s.width,
                    height: s.height,
                    startTime: s.startTime || 0,
                    endTime: s.endTime || 0,
                    direction: s.direction || "",
                    [UNDO_PICTURE_FIELD]: pictureRefOf(s.customImage),
                    ...(s.keepShape === false ? { keepShape: false } : {})   // only when off, so other snapshots read as they always did
                };
            }),
            sequence: [...p.sequence]
        };
    });

    const symbolsData = appState.symbols.map(s => {
        return {
            id: s.id,
            occurrenceId: s.occurrenceId,
            globalIndex: s.globalIndex,
            pageIndex: s.pageIndex,
            startTime: s.startTime || 0,
            endTime: s.endTime || 0,
            direction: s.direction || "",
            x: s.x,
            y: s.y,
            width: s.width,
            height: s.height,
            [UNDO_PICTURE_FIELD]: pictureRefOf(s.customImage),
        };
    });

    return JSON.stringify({
        pages: pagesData,
        symbols: symbolsData,
        globalSequence: appState.globalSequence,
        round: appState.round,
        songTitle: appState.songTitle,
        mode: appState.mode,
        styleConfig: appState.styleConfig,
        gridConfig: appState.gridConfig,
        scaffold: appState.scaffold,
        latencyOffset: appState.interaction.latencyOffset,
        // Only when there is one, so every other snapshot reads as it always did.
        ...(appState.alignment ? { alignment: appState.alignment } : {}),
        ...(appState.versions ? { versions: appState.versions } : {}),
    });
}

/** Keep `snapshot` as the newest step, unless it is the newest already; a new step leaves nothing to redo. */
function pushSnapshot(snapshot: string) {
    if (undoStack.length === 0 || undoStack[undoStack.length - 1] !== snapshot) {
        undoStack.push(snapshot);
        if (undoStack.length > 50) {
            undoStack.shift();
        }
        redoStack.length = 0; // Clear redo
        pruneUndoPictures();
    }
    updateUndoRedoUI();   // also when nothing new was kept: a nudge waiting for its snapshot may have enabled Undo
}

/**
 * A new project's history: the project as it begins is its first state, so its first edit can be undone (KD40) and it
 * can be saved at once (KD01). A project opened from a file or made from a video does the same.
 */
function beginHistory() {
    dropPendingSnapshot();   // a burst of nudges still waiting belongs to the project this one replaces
    hideMarksNote();         // and so does a note of what an edit of that project cleared
    undoStack.length = 0;
    redoStack.length = 0;
    beginAlignment();        // and so does the check of that project's two tracks, and any correction it held
    saveHistoryState();
}

function updateUndoRedoUI() {
    if (dom.global) {
        // Not during a recording (KD42): Undo would end it with the song still playing. A nudge waiting for its
        // snapshot is an edit already, so it can be undone, and leaves nothing to redo.
        const recording = appState.isRecordingSync;
        const pending = pendingSnapshot !== null;
        const own = makerHistoryHere();
        if (dom.global.btnUndo) dom.global.btnUndo.disabled = own ? !own.canUndo() : recording || (undoStack.length <= 1 && !pending);
        if (dom.global.btnRedo) dom.global.btnRedo.disabled = own ? !own.canRedo() : recording || pending || redoStack.length === 0;
        if (dom.global.btnSave) dom.global.btnSave.disabled = appState.pages.length === 0;
        if (dom.global.btnSavePackage) dom.global.btnSavePackage.disabled = appState.pages.length === 0;
    }
}

async function historyUndo() {
    const own = makerHistoryHere();
    if (own) { own.undo(); return; }
    if (appState.isRecordingSync) return;   // KD42: a recording is ended by its own controls, not by Undo
    flushPendingSnapshot();
    if (undoStack.length <= 1) return;
    const current = undoStack.pop()!;
    redoStack.push(current);

    const prev = undoStack[undoStack.length - 1];
    await applyHistorySnapshot(prev);
    updateUndoRedoUI();
}

async function historyRedo() {
    const own = makerHistoryHere();
    if (own) { own.redo(); return; }
    if (appState.isRecordingSync) return;
    flushPendingSnapshot();   // an edit waiting for its snapshot is newer than anything left to redo
    if (redoStack.length === 0) return;
    const next = redoStack.pop()!;
    undoStack.push(next);
    await applyHistorySnapshot(next);
    updateUndoRedoUI();
}

// Putting a snapshot back waits for the browser to decode each picture, so two presses of Undo
// or Redo made before the first had finished used to interleave: both emptied and refilled the
// same pages and song, and the project ended up with both joined (KD61). Each press has already
// moved the stacks, so the snapshots are put back one after the other, in the order pressed.
let historyApplying: Promise<void> = Promise.resolve();
function applyHistorySnapshot(snapshotStr: string): Promise<void> {
    const run = historyApplying.then(() => applyHistorySnapshotNow(snapshotStr));
    historyApplying = run.catch(() => undefined);   // one that fails does not stop the ones after it
    return run;
}

async function applyHistorySnapshotNow(snapshotStr: string) {
    try {
        const data = JSON.parse(snapshotStr);
        hideMarksNote();   // what it said was cleared is as the snapshot has it now
        appState.songTitle = data.songTitle || "";
        if (dom.upload.titleInput) (dom.upload.titleInput as HTMLInputElement).value = appState.songTitle;
        appState.mode = data.mode || "karaoke";
        // Merge (not replace) so snapshots from older versions missing newer
        // fields (e.g. prevCount) keep their defaults.
        appState.styleConfig = { ...appState.styleConfig, ...(data.styleConfig || {}) };
        normalizeRoundConfig(data.styleConfig);
        normalizePresentationMode();
        appState.gridConfig = data.gridConfig || appState.gridConfig;
        syncSensitivitySlider();   // the slider moves with the tiles it detected (KD39)
        appState.interaction.latencyOffset = data.latencyOffset || 0;
        syncLatencyControl();   // the slider and its number show the correction put back (KD73)
        appState.alignment = alignmentOf(data.alignment);   // the backing track's correction, or none, as the step had it
        appState.versions = versionsOf(data.versions);      // and the Reduced vocal, or none
        alignRun.auto = false;
        showAlignment();
        appState.globalSequence = Array.isArray(data.globalSequence) ? data.globalSequence : [];
        appState.round = (data.round && typeof data.round.start === 'number') ? data.round : { start: -1, end: -1 };
        appState.scaffold = normalizeScaffold(data.scaffold);
        _thumbCache.clear();

        // Undo and Redo put back the tiles, order and timings on each page, not its picture, so each page keeps the
        // picture it has now (captured before the array is emptied): that is the reliable source, and the load-time
        // originals are the fallback. Without this, an undo after a normal PDF/image upload wiped the background to a
        // blank "Placeholder" page (a white screen). They can change how many pages there are, though: Add page is an
        // edit like any other, so a page that Redo brings back has no picture here (KD81).
        const liveImages = appState.pages.map(p => p.image);
        // Likewise which board each page came from: not part of what undo edits.
        const liveSources = appState.pages.map(p => p.source);
        // The tiles selected, by who they are: a tile stays selected only if it is still there, on the page shown (KD81).
        const selectedIds = new Set(Array.from(appState.interaction.selectedIndices,
            (i) => appState.pages[appState.currentPageIndex]?.symbols[i]?.id).filter((id): id is string => !!id));

        // A snapshot names each picture (KD62); each tile, and the song's entry made from it, gets back the very
        // picture it had, so the two are the same picture again: Finish tells whether the song is current by
        // comparing them, and a project must not ask about discarding a recording after Undo for pictures that have
        // not changed.
        const pictureFor = (ref: string | undefined): HTMLImageElement | null => (ref ? undoPictures.get(ref) ?? null : null);

        // Apply pages
        appState.pages = [];
        for (let pIdx = 0; pIdx < data.pages.length; pIdx++) {
            const p = data.pages[pIdx];

            // Re-use the live background image, then any load-time original.
            let img = new Image();
            const originalBackgrounds = (window as any)._originalPageBackgrounds;
            if (liveImages[pIdx]) {
                img = liveImages[pIdx];
            } else if (originalBackgrounds && originalBackgrounds[pIdx] && originalBackgrounds[pIdx].image) {
                img = originalBackgrounds[pIdx].image;
            } else if (makeActive || appState.mode === 'board') {
                // A board's pages are blank, so a page added to one comes back blank and white, as Add page made it,
                // not as the grey stand-in for an uploaded page whose picture was lost (KD81).
                img = await blankPageImage(p.width || 800, p.height || 1100);
            } else {
                const canvas = document.createElement('canvas');
                canvas.width = p.width || 800;
                canvas.height = p.height || 1100;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = "#f5f5f5";
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = "#ccc";
                    ctx.font = "16px sans-serif";
                    ctx.textAlign = "center";
                    ctx.fillText(`Placeholder background`, canvas.width / 2, canvas.height / 2);
                }
                img.src = canvas.toDataURL();
                await new Promise(r => img.onload = r);
            }

            const symbols = [];
            for (const s of p.symbols) {
                const customImageObj = pictureFor(s[UNDO_PICTURE_FIELD]);
                symbols.push({
                    ...(s.id ? { id: s.id } : {}),
                    x: s.x,
                    y: s.y,
                    width: s.width,
                    height: s.height,
                    direction: s.direction || "",
                    startTime: s.startTime || 0,
                    endTime: s.endTime || 0,
                    ...(s.keepShape === false ? { keepShape: false } : {}),
                    customImage: customImageObj
                });
            }

            appState.pages.push({
                image: img,
                width: p.width || img.naturalWidth,
                height: p.height || img.naturalHeight,
                ...(liveSources[pIdx] ? { source: liveSources[pIdx] } : {}),
                symbols: symbols,
                sequence: p.sequence || []
            });
        }

        // Apply flat symbols
        appState.symbols = [];
        for (const s of data.symbols) {
            const customImageObj = pictureFor(s[UNDO_PICTURE_FIELD]);
            appState.symbols.push({
                ...(s.id ? { id: s.id } : {}),
                ...(s.occurrenceId ? { occurrenceId: s.occurrenceId } : {}),
                globalIndex: s.globalIndex,
                pageIndex: s.pageIndex,
                startTime: s.startTime || 0,
                endTime: s.endTime || 0,
                direction: s.direction || '',
                x: s.x, y: s.y, width: s.width, height: s.height,
                customImage: customImageObj
            });
        }

        // The flat list is restored directly (not rebuilt), so re-mirror each
        // occurrence's scaffold assignment from the restored globalSequence.
        syncFlatRemovalLevels();
        scaffoldLastTile = -1;   // flat indices may have shifted under the snapshot

        // Undo and Redo can take away the page shown or the tile selected (Add page, Add tile): the view goes back to a
        // page that is there, and says so, and only tiles still there stay selected. A press on the board, or a picture
        // chosen for the selected tile, used to throw on what had gone (KD81).
        appState.currentPageIndex = pageOfGridPutBack() ?? Math.max(0, Math.min(appState.currentPageIndex, appState.pages.length - 1));
        const selected = appState.interaction.selectedIndices;
        selected.clear();
        appState.pages[appState.currentPageIndex]?.symbols.forEach((sym, i) => { if (sym.id && selectedIds.has(sym.id)) selected.add(i); });
        updatePageLabels();   // the toolbar is refreshed with the view, below

        // The style controls show the style put back on every view, not only on the Result view: a stage picked on the
        // Sync view reads them all, and would put back the style the Undo took away (KD99). The canon's entries are
        // left as the snapshot has them, as before: the Result view clamps them as it is set up.
        syncStyleControls(false);

        // In the Sync view the selected tile stays selected where it is still there (setupSyncView starts with
        // none), so a nudge that was undone can be tried again on the same tile with the same keys.
        const syncSelected = appState.interaction.selectedSyncIndex;
        refreshActiveView();
        if (appState.currentView === 'sync-view' && syncSelected >= 0 && syncSelected < appState.symbols.length) {
            appState.interaction.selectedSyncIndex = syncSelected;
            selectTimelineTile(0);
        }
    } catch (e) {
        console.error("Undo/Redo apply state failed:", e);
    }
}

window.addEventListener('load', init);
export default {};