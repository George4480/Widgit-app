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
// index.tsx, applied to these defaults instead of the live settings. A value a file
// holds that they change (one of the wrong kind, or out of the app's range) is said,
// as a warning that names the setting, what the file held and what it is now; a
// setting the file does not hold (or holds as null) takes its default unsaid.

import type { GridConfig, ScaffoldConfig, StyleConfig } from '../types';
import { FIRST_GRID, readGrid, readRunsOn } from '../geometry/board-grid';
import { clampWordBand, levelMaskMode, WORD_BAND_DEFAULT, WORD_BAND_MAX, WORD_BAND_MIN } from '../scaffold';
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

export const PRESENTATION_MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical', 'lanes', 'lanesGrid'] as const;

/** Each presentation mode as the Result view names it. */
export const PRESENTATION_NAMES: Readonly<Record<(typeof PRESENTATION_MODES)[number], string>> = {
    conveyor: 'Conveyor', sheet: 'Follow the sheet', spotlight: 'Spotlight', phraseLine: 'Phrase line', nowNext: 'Now/Next', vertical: 'Vertical',
    lanes: 'Lanes', lanesGrid: 'Lanes grid',
};

/**
 * The old sheetMode flag for a presentation mode: true for the sheet, and for the lanes (a tune written on the stave
 * three ways at once), so a build that does not know the lanes shows a tune saved in them as its sheet.
 */
export const sheetModeOf = (mode: string): boolean => mode === 'sheet' || mode === 'lanes' || mode === 'lanesGrid';

export const defaultStyle = (): StyleConfig => clone(LEGACY_STYLE_DEFAULTS) as StyleConfig;
export const defaultGrid = (): GridConfig => clone(LEGACY_GRID_DEFAULTS) as GridConfig;
export const defaultScaffold = (): ScaffoldConfig => clone(LEGACY_SCAFFOLD_DEFAULTS) as ScaffoldConfig;

/** Clamp to [lo, hi]; a value that is not a usable number (or is 0) becomes `fallback` first, as `v || fallback` always did. */
function clampOr(v: unknown, lo: number, hi: number, fallback: number): number {
    const n = Number(v) || fallback;
    return Math.max(lo, Math.min(hi, n));
}

/** Whether a file holds a value for `key`: null counts as not holding one. */
const holds = (raw: Record<string, unknown> | undefined, key: string): raw is Record<string, unknown> =>
    !!raw && hasOwn(raw, key) && raw[key] !== null && raw[key] !== undefined;

/** A value as a message quotes it: text in quotes, anything else as JSON would write it, cut short. */
function quoted(v: unknown): string {
    const text = typeof v === 'string' ? `"${v}"` : JSON.stringify(v) ?? String(v);
    return text.length > 24 ? `${text.slice(0, 21)}...` : text;
}

/** "(7) is not one the app has (2 to 4), so it is 4" or "could not be read, so it is 2", for a count a file holds. */
function countSaid(name: string, raw: unknown, now: number, lo: number, hi: number): string {
    return typeof raw === 'number' && Number.isFinite(raw)
        ? `${name} (${raw}) is not one the app has (${lo} to ${hi}), so it is ${now}.`
        : `${name} could not be read, so it is ${now}.`;
}

const settingSaid = (issues: Issue[], path: string, message: string) => { issues.push(issueWarning('settings.value', path, message)); };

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

    if (typeof c.canonEnabled !== 'boolean') c.canonEnabled = false;
    if (holds(had, 'canonEnabled') && typeof had.canonEnabled !== 'boolean') {
        settingSaid(issues, `${path}.canonEnabled`, 'Whether the canon is on could not be read, so it is off.');
    }
    if (!Array.isArray(c.canonEntries)) {
        // Unreadable entries are not guessed at: a canon that is on would bring its voices in at the defaults, tiles the
        // teacher never chose, so its voices are left out until their entries are picked again.
        c.canonEntries = c.canonEnabled ? [-1, -1, -1] : [2, 4, 6];
        if (holds(had, 'canonEntries')) {
            settingSaid(issues, `${path}.canonEntries`, c.canonEnabled
                ? "The canon's entries could not be read, so they were cleared: its voices are left out until you pick their entries again."
                : "The canon's entries could not be read, so they were set to their defaults.");
        }
    }
    c.roundVoices = clampOr(c.roundVoices, 2, 3, 2);
    c.canonVoices = clampOr(c.canonVoices, 2, 4, 2);
    if (holds(had, 'roundVoices') && Number(had.roundVoices) !== c.roundVoices) {
        settingSaid(issues, `${path}.roundVoices`, countSaid("The round's number of voices", had.roundVoices, c.roundVoices, 2, 3));
    }
    if (holds(had, 'canonVoices') && Number(had.canonVoices) !== c.canonVoices) {
        settingSaid(issues, `${path}.canonVoices`, countSaid("The canon's number of voices", had.canonVoices, c.canonVoices, 2, 4));
    }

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
        if (holds(had, 'canonPhrasesEnabled')) {
            settingSaid(issues, `${path}.canonPhrasesEnabled`, 'Whether each canon voice sings its own phrase could not be read, so every voice sings the whole line.');
        }
    }
    // Each voice's phrase is a first and a last tile. Lists that cannot be read are not half kept: every voice sings the
    // whole line, rather than a phrase that ends where the teacher never chose.
    if (!Array.isArray(c.canonStarts) || !Array.isArray(c.canonEnds)) {
        c.canonStarts = [0, 0, 0];
        c.canonEnds = [-1, -1, -1];
        if (c.canonPhrasesEnabled && (holds(had, 'canonStarts') || holds(had, 'canonEnds'))) {
            settingSaid(issues, `${path}.canonStarts`, "The canon voices' phrases could not be read, so every voice sings the whole line.");
        }
    }
    // The unison finish has no older equivalent to infer: a file that predates it
    // never had one.
    if (had && !hasOwn(had, 'canonUnisonFinish')) c.canonUnisonFinish = false;
    else if (typeof c.canonUnisonFinish !== 'boolean') {
        c.canonUnisonFinish = false;
        if (holds(had, 'canonUnisonFinish')) settingSaid(issues, `${path}.canonUnisonFinish`, "The canon's unison ending could not be read, so it is off.");
    }
    // How many times the leader repeats the ending loop: 0 is Auto, as many as every voice needs to finish together.
    const repeats: unknown = c.canonLoopRepeats;
    if (typeof repeats !== 'number' || !Number.isFinite(repeats) || repeats < 0) {
        c.canonLoopRepeats = 0;
        if (holds(had, 'canonLoopRepeats')) {
            settingSaid(issues, `${path}.canonLoopRepeats`, "How many times the canon's ending loop repeats could not be read, so it is Auto.");
        }
    }

    // Reduce animation for this video: only its three values are kept; anything else is as if it were not there (the
    // device decides), as it is in every file from before it existed.
    const reduce: unknown = c.reduceAnimation;
    if (reduce !== undefined && reduce !== 'device' && reduce !== 'on' && reduce !== 'off') {
        delete c.reduceAnimation;
        if (holds(had, 'reduceAnimation')) {
            settingSaid(issues, `${path}.reduceAnimation`, "Reduce animation for this video could not be read, so it follows the device's setting.");
        }
    }

    if (!(PRESENTATION_MODES as readonly string[]).includes(c.presentationMode)) {
        c.presentationMode = c.sheetMode ? 'sheet' : 'conveyor';
        if (holds(had, 'presentationMode')) {
            settingSaid(issues, `${path}.presentationMode`,
                `The presentation mode (${quoted(had.presentationMode)}) is not one this version has, so it is ${PRESENTATION_NAMES[c.presentationMode]}.`);
        }
    }
    c.sheetMode = sheetModeOf(c.presentationMode);
    return c;
}

export function normalizeGrid(saved: unknown, issues: Issue[] = [], path = 'gridConfig'): GridConfig {
    if (saved !== undefined && saved !== null && !isRecord(saved)) {
        issues.push(issueWarning('settings.grid', path, 'The grid settings are not readable and have been reset to their defaults.'));
    }
    const grid = { ...defaultGrid(), ...(isRecord(saved) ? saved : {}) } as GridConfig;
    // The grid of a board made from cards: one that is not a grid is left out, which is the first one, and said.
    if (hasOwn(grid, 'board')) {
        const board = readGrid(grid.board);
        if (board !== null) {
            const kept: unknown = grid.board!.runsOn ?? [], runsOn = readRunsOn(kept);
            if (runsOn === null) settingSaid(issues, `${path}.board.runsOn`, 'Which of the board\'s pages run on from the one before could not be read. The cards are where they were.');
            grid.board = { ...board, ...(runsOn?.length ? { runsOn } : {}) };
        } else {
            const held = grid.board !== null;
            delete grid.board;
            if (held) settingSaid(issues, `${path}.board`, `How many cards go across the board and down could not be read, so it is ${FIRST_GRID.across} across and ${FIRST_GRID.down} down. The cards are where they were.`);
        }
    }
    return grid;
}

/**
 * A file's scaffold settings laid over the defaults, so older files (missing the
 * section, or missing newer keys) keep sane values, and the transient bits that
 * must never carry across a load are reset.
 */
export function normalizeScaffold(saved: unknown, issues: Issue[] = [], path = 'scaffold'): ScaffoldConfig {
    const hadScaffold = isRecord(saved);
    if (saved !== undefined && saved !== null && !hadScaffold) {
        issues.push(issueWarning('settings.scaffold', path, 'The stage settings are not readable and have been reset to their defaults.'));
    }
    const had = hadScaffold ? saved : undefined;
    const s = { ...defaultScaffold(), ...(had ?? {}) } as ScaffoldConfig;
    s.enabled = !!s.enabled;
    if (holds(had, 'enabled') && typeof had.enabled !== 'boolean') {
        settingSaid(issues, `${path}.enabled`, `Whether the stages are on could not be read, so they are ${s.enabled ? 'on' : 'off'}.`);
    }
    s.levelCount = Math.max(1, Math.min(SCAFFOLD_MAX_LEVELS, Math.round(s.levelCount) || 3));
    if (holds(had, 'levelCount') && Number(had.levelCount) !== s.levelCount) {
        settingSaid(issues, `${path}.levelCount`, countSaid('The number of stages', had.levelCount, s.levelCount, 1, SCAFFOLD_MAX_LEVELS));
    }
    s.previewLevel = Math.max(0, Math.min(s.levelCount, Math.round(s.previewLevel) || 0));
    s.selectedAssignmentLevel = 0; // never resume in an armed assignment mode
    if (s.exportMode !== 'progressive') {
        if (holds(had, 'exportMode') && had.exportMode !== 'single') {
            settingSaid(issues, `${path}.exportMode`, 'How the stages are exported could not be read, so each stage is exported as its own video.');
        }
        s.exportMode = 'single';
    }
    // A project saved before mask modes existed blanked every masked tile. Keep it
    // looking as it was left, rather than applying the new default progression to
    // somebody's finished work.
    if (hadScaffold && !Array.isArray((saved as Record<string, unknown>).levelModes)) {
        s.levelModes = Array(SCAFFOLD_MAX_LEVELS).fill('blank');
        if (holds(had, 'levelModes')) {
            settingSaid(issues, `${path}.levelModes`, 'What each stage shows could not be read, so every stage blanks its tiles, as older versions did.');
        }
    } else if (had && Array.isArray(had.levelModes)) {
        const unread = had.levelModes.slice(0, SCAFFOLD_MAX_LEVELS)
            .map((m, i) => (m !== null && m !== undefined && levelMaskMode(had.levelModes as ScaffoldConfig['levelModes'], i + 1) !== m ? i + 1 : 0))
            .filter((n) => n > 0);
        if (unread.length === 1) settingSaid(issues, `${path}.levelModes`, `What stage ${unread[0]} shows could not be read, so it blanks its tiles.`);
        if (unread.length > 1) {
            settingSaid(issues, `${path}.levelModes`,
                `What stages ${unread.slice(0, -1).join(', ')} and ${unread[unread.length - 1]} show could not be read, so they blank their tiles.`);
        }
    }
    s.levelModes = Array.from({ length: SCAFFOLD_MAX_LEVELS }, (_, i) => levelMaskMode(s.levelModes, i + 1));
    s.wordBand = clampWordBand(Number(s.wordBand));
    if (holds(had, 'wordBand') && Number(had.wordBand) !== s.wordBand) {
        const pct = (v: number) => `${Math.round(v * 100)}%`;
        const raw = had.wordBand;
        settingSaid(issues, `${path}.wordBand`, typeof raw === 'number' && Number.isFinite(raw) && raw > 0
            ? `The word strip (${pct(raw)} of a tile) is outside the ${pct(WORD_BAND_MIN)} to ${pct(WORD_BAND_MAX)} the app has, so it is ${pct(s.wordBand)}.`
            : `The word strip could not be read, so it is ${pct(s.wordBand)} of a tile.`);
    }
    return s;
}

export function normalizeLatency(saved: unknown, issues: Issue[] = [], path = 'latencyOffset'): number {
    if (saved === undefined) return LEGACY_LATENCY_OFFSET;
    if (typeof saved === 'number' && Number.isFinite(saved)) return saved;
    issues.push(issueWarning('settings.latency', path, 'The latency offset is not a number and has been reset to 0.'));
    return LEGACY_LATENCY_OFFSET;
}
