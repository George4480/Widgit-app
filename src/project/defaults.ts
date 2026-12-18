// What a setting is when a file does not say.
//
// These are the values the app started a session with when the format was
// written, FROZEN. They are deliberately not the defaults a NEW project gets, and
// they are not whatever the previous project left in the open page. The three
// differ: a new project's spacing can change next year, but a file that never
// recorded a spacing must not change its look when it does, and must not borrow
// the spacing of the project that was open before it (KD35).
//
// The normalisers below are the loader's rules for old files, as they were in
// index.tsx, applied to these defaults instead of the live settings.

import type { GridConfig, ScaffoldConfig, StyleConfig } from '../types';
import { clampWordBand, levelMaskMode, WORD_BAND_DEFAULT } from '../scaffold';
import { hasOwn, isRecord } from './guards';
import { issueWarning, type Issue } from './issues';

function deepFreeze<T>(value: T): T {
    if (value && typeof value === 'object') {
        for (const v of Object.values(value as object)) deepFreeze(v);
        Object.freeze(value);
    }
    return value;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export const LEGACY_STYLE_DEFAULTS: Readonly<StyleConfig> = deepFreeze<StyleConfig>({
    backgroundColor: '#f0f8ff',
    activeScale: 1.1,
    nextCount: 2,
    nextScale: 0.7,
    nextOpacity: 0.7,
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
    canonLoopRepeats: 0,
    canonUnisonFinish: false,
    canonCountdown: true,
    exportRes: '720',
    canonCountInBeats: 4,
    sheetMode: false,
    presentationMode: 'conveyor',
});

export const LEGACY_GRID_DEFAULTS: Readonly<GridConfig> = deepFreeze<GridConfig>({ contentThreshold: 245 });

/** The latency offset, in seconds, of a file that has none. */
export const LEGACY_LATENCY_OFFSET = 0;

export const SCAFFOLD_MAX_LEVELS = 6;

export const LEGACY_SCAFFOLD_DEFAULTS: Readonly<ScaffoldConfig> = deepFreeze<ScaffoldConfig>({
    enabled: false,
    levelCount: 3,
    levelModes: ['symbol', 'word', 'blank', 'blank', 'blank', 'blank'],
    wordBand: WORD_BAND_DEFAULT,
    selectedAssignmentLevel: 0,
    previewLevel: 0,
    exportMode: 'single',
});

export const PRESENTATION_MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical'] as const;

export const defaultStyle = (): StyleConfig => clone(LEGACY_STYLE_DEFAULTS) as StyleConfig;
export const defaultGrid = (): GridConfig => clone(LEGACY_GRID_DEFAULTS) as GridConfig;
export const defaultScaffold = (): ScaffoldConfig => clone(LEGACY_SCAFFOLD_DEFAULTS) as ScaffoldConfig;

/** Clamp to [lo, hi]; a value that is not a usable number (or is 0) becomes `fallback` first, as `v || fallback` always did. */
function clampOr(v: unknown, lo: number, hi: number, fallback: number): number {
    const n = Number(v) || fallback;
    return Math.max(lo, Math.min(hi, n));
}

/**
 * A file's `styleConfig` laid over the frozen defaults, then the rules the loader
 * has always applied: the round and canon settings are brought into range, the
 * per-voice phrase switch is inferred for files from before it existed, and the
 * presentation mode is derived from the old `sheetMode` flag when a file has no
 * mode. Keys this build does not know are kept.
 */
export function normalizeStyle(saved: unknown, issues: Issue[] = [], path = 'styleConfig'): StyleConfig {
    if (saved !== undefined && !isRecord(saved)) {
        issues.push(issueWarning('settings.style', path, 'The style settings are not readable and have been reset to their defaults.'));
    }
    const had = isRecord(saved) ? saved : undefined;
    const c = { ...defaultStyle(), ...(had ?? {}) } as StyleConfig;

    // A file saved before presentationMode existed only has sheetMode. The merge
    // above leaves presentationMode at its default, which is itself a valid mode
    // and would look "already set", so this reads the raw file instead.
    if (had && !hasOwn(had, 'presentationMode')) c.presentationMode = c.sheetMode ? 'sheet' : 'conveyor';

    if (!Array.isArray(c.canonEntries)) c.canonEntries = [2, 4, 6];
    if (typeof c.canonEnabled !== 'boolean') c.canonEnabled = false;
    c.roundVoices = clampOr(c.roundVoices, 2, 3, 2);
    c.canonVoices = clampOr(c.canonVoices, 2, 4, 2);

    // Per-voice phrases became opt-in after they shipped always-on. A file from
    // before the switch has no flag, so it is inferred from the picks: anything
    // other than "every voice sings the whole line" was set up on purpose and has
    // to keep playing that way.
    if (had && !hasOwn(had, 'canonPhrasesEnabled')) {
        const starts = Array.isArray(had.canonStarts) ? had.canonStarts : [];
        const ends = Array.isArray(had.canonEnds) ? had.canonEnds : [];
        c.canonPhrasesEnabled = starts.some((s: number) => (s ?? 0) > 0) || ends.some((e: number) => (e ?? -1) >= 0);
    } else if (typeof c.canonPhrasesEnabled !== 'boolean') {
        c.canonPhrasesEnabled = false;
    }
    // The unison finish has no older equivalent to infer: a file that predates it
    // never had one.
    if (had && !hasOwn(had, 'canonUnisonFinish')) c.canonUnisonFinish = false;
    else if (typeof c.canonUnisonFinish !== 'boolean') c.canonUnisonFinish = false;

    // Reduce animation for this video: only its three values are kept; anything else is as if it were not there (the
    // device decides), as it is in every file from before it existed.
    const reduce: unknown = c.reduceAnimation;
    if (reduce !== undefined && reduce !== 'device' && reduce !== 'on' && reduce !== 'off') delete c.reduceAnimation;

    if (!(PRESENTATION_MODES as readonly string[]).includes(c.presentationMode)) {
        c.presentationMode = c.sheetMode ? 'sheet' : 'conveyor';
    }
    c.sheetMode = c.presentationMode === 'sheet';
    return c;
}

export function normalizeGrid(saved: unknown, issues: Issue[] = [], path = 'gridConfig'): GridConfig {
    if (saved !== undefined && saved !== null && !isRecord(saved)) {
        issues.push(issueWarning('settings.grid', path, 'The grid settings are not readable and have been reset to their defaults.'));
    }
    return { ...defaultGrid(), ...(isRecord(saved) ? saved : {}) } as GridConfig;
}

/**
 * A file's scaffold settings laid over the defaults, so older files (missing the
 * section, or missing newer keys) keep sane values, and the transient bits that
 * must never carry across a load are reset.
 */
export function normalizeScaffold(saved: unknown): ScaffoldConfig {
    const hadScaffold = isRecord(saved);
    const s = { ...defaultScaffold(), ...(hadScaffold ? saved : {}) } as ScaffoldConfig;
    s.enabled = !!s.enabled;
    s.levelCount = Math.max(1, Math.min(SCAFFOLD_MAX_LEVELS, Math.round(s.levelCount) || 3));
    s.previewLevel = Math.max(0, Math.min(s.levelCount, Math.round(s.previewLevel) || 0));
    s.selectedAssignmentLevel = 0; // never resume in an armed assignment mode
    if (s.exportMode !== 'progressive') s.exportMode = 'single';
    // A project saved before mask modes existed blanked every masked tile. Keep it
    // looking as it was left, rather than applying the new default progression to
    // somebody's finished work.
    if (hadScaffold && !Array.isArray((saved as Record<string, unknown>).levelModes)) {
        s.levelModes = Array(SCAFFOLD_MAX_LEVELS).fill('blank');
    }
    s.levelModes = Array.from({ length: SCAFFOLD_MAX_LEVELS }, (_, i) => levelMaskMode(s.levelModes, i + 1));
    s.wordBand = clampWordBand(Number(s.wordBand));
    return s;
}

export function normalizeLatency(saved: unknown, issues: Issue[] = [], path = 'latencyOffset'): number {
    if (saved === undefined) return LEGACY_LATENCY_OFFSET;
    if (typeof saved === 'number' && Number.isFinite(saved)) return saved;
    issues.push(issueWarning('settings.latency', path, 'The latency offset is not a number and has been reset to 0.'));
    return LEGACY_LATENCY_OFFSET;
}
