// Reading a project file into a draft. The file is whatever was found on a disk:
// any version of the format, hand edited, damaged, or not a project at all. This
// reads it defensively and says what it did.
//
// An ERROR is a file that cannot be a project: nothing is built and nothing may
// change. Everything else is repaired and reported as a warning, so a file that
// loads today still loads. The rules for repairs are the loader's own, written
// down: a step that points at a missing tile is dropped with its own timing
// (KD34), pages nobody ordered are not dropped (KD53), and settings a file lacks
// take their defaults rather than the open project's values (KD35). Every repair that
// changes or leaves out something the file held is said (KD79): the load report lists
// each warning, so a teacher knows what survived.

import { normalizeGrid, normalizeLatency, normalizeScaffold, normalizeStyle } from './defaults';
import { effectiveOrder, readAssetRecord, tidyTiming, type DraftPage, type DraftStep, type DraftTile, type ProjectDraft } from './draft';
import { isFiniteNumber, isInteger, isRecord } from './guards';
import { idsUsable, isAssetId, readCounters } from './ids';
import { issueError, issueWarning, type Issue } from './issues';
import { FALLBACK_PAGE, LIMITS } from './limits';
import { readAlignment } from './alignment';
import { readVersions } from './versions';
import { readResources } from './resources';
import { pageBoxOf } from './page-box';
import { ACCEPTED_APP_NAMES, NEWEST_FORMAT, type AssetRecord, type ModelAudio, type ModelTiming, type PageSource, type SourceNames } from './model';

export interface ParseResult {
    /** Null when the file cannot be a project; `issues` then holds the errors. */
    draft: ProjectDraft | null;
    issues: Issue[];
    /** The format version the file says it is, or 0.1.0 for a file that does not say. */
    from: string;
}

/** Top-level keys this build reads. Others are reported, and not kept. */
const KNOWN_KEYS = new Set([
    'app', 'version', 'date', 'songTitle', 'mode', 'sourceFiles', 'styleConfig', 'gridConfig', 'scaffold',
    'latencyOffset', 'currentView', 'globalSequence', 'timings', 'round', 'pages', 'ids', 'assets', 'audio', 'resources', 'timing', 'versions',
]);

/** -1, 0 or 1 as the first version is before, equal to or after the second. Parts that are not numbers count as 0. */
export function compareVersions(a: string, b: string): number {
    const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
    const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A value the file holds: null counts as none. */
const held = (v: unknown): boolean => v !== undefined && v !== null;

function readNames(raw: unknown, issues: Issue[]): SourceNames {
    const r = isRecord(raw) ? raw : {};
    const names: SourceNames = {
        pdfName: str(r.pdfName),
        imageNames: Array.isArray(r.imageNames) ? r.imageNames.filter((n): n is string => typeof n === 'string') : [],
        audioVocalName: str(r.audioVocalName),
        audioBackingName: str(r.audioBackingName),
    };
    const unread = (held(raw) && !isRecord(raw))
        || (['pdfName', 'audioVocalName', 'audioBackingName'] as const).some((k) => held(r[k]) && typeof r[k] !== 'string')
        || (held(r.imageNames) && (!Array.isArray(r.imageNames) || names.imageNames.length < r.imageNames.length));
    if (unread) {
        issues.push(issueWarning('names.invalid', 'sourceFiles', 'Some names of the files this project was made from could not be read, and were left out.'));
    }
    return names;
}

/**
 * "Cue 2", "Cues 2 and 5", "Cues 2, 5 and 9", "Cues 2, 3, 4, 5, 6, 7 and 3 more": the places in the reading order as a
 * person counts them, from 1, in the owner's word for them (19 December: say "Cue 2 is now untimed"). Each sentence
 * that names them begins with them, saying what each one is now.
 */
export function cuesNamed(numbers: readonly number[]): string {
    if (numbers.length === 1) return `Cue ${numbers[0]}`;
    const shown = numbers.slice(0, 6);
    const rest = numbers.length - shown.length;
    if (rest > 0) return `Cues ${shown.join(', ')} and ${rest} more`;
    return `Cues ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** Recorded timings past the song's last cue, which are left out. */
function extraTimings(n: number): string {
    return `${n === 1 ? 'A recorded timing comes' : `${n} recorded timings come`} after the song's last cue, and ${n === 1 ? 'was' : 'were'} left out.`;
}

/** A recorded timing that is there and cannot be used: not a timing at all, or times that are not numbers. */
function timingUnreadable(raw: unknown): boolean {
    if (raw === undefined) return false;
    if (!isRecord(raw)) return true;
    return (raw.st !== undefined && !isFiniteNumber(raw.st)) || (raw.et !== undefined && !isFiniteNumber(raw.et));
}

/** A recorded timing whose times can be used but whose direction cannot. */
const directionUnreadable = (raw: unknown): boolean => isRecord(raw) && raw.dir !== undefined && typeof raw.dir !== 'string';

function readSource(raw: unknown, path: string, issues: Issue[]): PageSource | undefined {
    if (raw === undefined) return undefined;
    if (isRecord(raw) && isAssetId(raw.asset) && isInteger(raw.page) && raw.page >= 1) {
        if (raw.pageBox === undefined) return { asset: raw.asset, page: raw.page };
        // A page read wider than its own area has its tiles placed on the wider page. Without knowing how much wider,
        // the board's picture would go in the wrong place under them, so the whole record is left out, not half kept.
        const pageBox = pageBoxOf(raw.pageBox);
        if (pageBox) return { asset: raw.asset, page: raw.page, pageBox };
    }
    issues.push(issueWarning('source.invalid', path, 'The record of where this page came from is not valid and was left out.'));
    return undefined;
}

function readTiming(raw: unknown): ModelTiming | undefined {
    // A timing with one time unreadable is not half kept: an end of 0 after a real start is no timing either.
    if (!isRecord(raw) || timingUnreadable(raw)) return undefined;
    return tidyTiming({
        start: isFiniteNumber(raw.st) ? raw.st : 0,
        end: isFiniteNumber(raw.et) ? raw.et : 0,
        direction: typeof raw.dir === 'string' ? raw.dir : '',
    });
}

/** Say which cues are now untimed (their recorded timings could not be read), and which have lost their musical direction. */
function sayTimings(issues: Issue[], path: string, unread: readonly number[], undirected: readonly number[]) {
    if (unread.length > 0) {
        issues.push(issueWarning('timings.unreadable', path, unread.length === 1
            ? `${cuesNamed(unread)} is now untimed: its recorded timing could not be read.`
            : `${cuesNamed(unread)} are now untimed: their recorded timings could not be read.`));
    }
    if (undirected.length > 0) {
        issues.push(issueWarning('timings.direction', path, undirected.length === 1
            ? `${cuesNamed(undirected)} now has no musical direction: the one recorded could not be read.`
            : `${cuesNamed(undirected)} now have no musical direction: the ones recorded could not be read.`));
    }
}

export function parseSave(raw: unknown): ParseResult {
    const issues: Issue[] = [];
    const fail = (code: string, path: string, message: string): ParseResult => {
        issues.push(issueError(code, path, message));
        return { draft: null, issues, from: '' };
    };

    if (!isRecord(raw)) return fail('file.not-object', '', 'This is not a project file.');
    if (typeof raw.app !== 'string' || !ACCEPTED_APP_NAMES.includes(raw.app)) {
        return fail('file.wrong-app', 'app', 'Invalid project file. Must be a See Song project.');
    }
    const from = typeof raw.version === 'string' ? raw.version : '0.1.0';
    if (compareVersions(from, NEWEST_FORMAT) > 0) {
        issues.push(issueWarning('version.newer', 'version',
            `This project was saved by a newer version of See Song (format ${from}). Parts of it this version does not know will not be kept if you save.`));
    }
    for (const key of Object.keys(raw)) {
        if (!KNOWN_KEYS.has(key) && !key.startsWith('_')) {
            issues.push(issueWarning('key.unknown', key, `The file has a section this version does not know (${key}); it will not be kept if you save.`));
        }
    }

    // ---- pages and tiles ----
    if (!Array.isArray(raw.pages) || raw.pages.length === 0) return fail('pages.missing', 'pages', 'The project has no pages.');
    if (raw.pages.length > LIMITS.pages) return fail('pages.too-many', 'pages', `The project has more than ${LIMITS.pages} pages.`);
    const pages: DraftPage[] = [];
    // Each page's own reading order as the file holds it (files from before the one reading order): 'unreadable' when
    // it is not a list. Only a file with no usable reading order plays it, and then what it loses is said.
    const legacyHeld: (unknown[] | 'unreadable' | undefined)[] = [];
    let tileTotal = 0;
    for (let pi = 0; pi < raw.pages.length; pi++) {
        const p = raw.pages[pi];
        const where = `pages[${pi}]`;
        if (!isRecord(p) || !Array.isArray(p.symbols)) return fail('page.invalid', where, `Page ${pi + 1} has no list of tiles.`);
        if (p.symbols.length > LIMITS.tilesPerPage) return fail('tiles.too-many', where, `Page ${pi + 1} has more than ${LIMITS.tilesPerPage} tiles.`);
        tileTotal += p.symbols.length;
        if (tileTotal > LIMITS.tiles) return fail('tiles.too-many', 'pages', `The project has more than ${LIMITS.tiles} tiles.`);

        const side = (v: unknown, fallback: number, name: string): number => {
            if (v === undefined || v === null || v === 0) return fallback;
            // A canvas is whole pixels: one under a pixel across has nothing to draw on or read back.
            if (isFiniteNumber(v) && v >= 1 && v <= LIMITS.pageSide) return v;
            issues.push(issueWarning('page.size', `${where}.${name}`, `Page ${pi + 1} has a ${name} that is not usable, so ${fallback} was used.`));
            return fallback;
        };
        const tiles: DraftTile[] = [];
        for (let si = 0; si < p.symbols.length; si++) {
            const s = p.symbols[si];
            const tw = `${where}.symbols[${si}]`;
            if (!isRecord(s)) return fail('tile.invalid', tw, `Tile ${si + 1} on page ${pi + 1} is not a tile.`);
            const bad: string[] = [];
            const geo = (v: unknown, name: string): number => {
                if (isFiniteNumber(v)) return v;
                bad.push(name);
                return 0;
            };
            const tile: DraftTile = { x: geo(s.x, 'x'), y: geo(s.y, 'y'), width: geo(s.width, 'width'), height: geo(s.height, 'height') };
            if (bad.length) issues.push(issueWarning('tile.geometry', tw, `Tile ${si + 1} on page ${pi + 1} has no usable ${bad.join(', ')}; 0 was used.`));
            if (typeof s.id === 'string') tile.id = s.id;
            const pic = s.customImageBase64;
            if (typeof pic === 'string' && pic !== '') {
                if (!pic.startsWith('data:image/')) {
                    issues.push(issueWarning('tile.picture', tw, `The picture on tile ${si + 1} of page ${pi + 1} is not an embedded image, and was left out.`));
                } else {
                    // Whatever size it is: Save writes a picture at the size it came in, and the Release 0
                    // build read any it was given. The file's own size already bounds the pictures in it.
                    tile.picture = pic;
                }
            } else if (pic !== undefined && pic !== null && pic !== '' && pic !== false && pic !== 0) {
                issues.push(issueWarning('tile.picture', tw, `The picture on tile ${si + 1} of page ${pi + 1} is not readable, and was left out.`));
            }
            tiles.push(tile);
        }
        const page: DraftPage = {
            width: side(p.width, FALLBACK_PAGE.width, 'width'),
            height: side(p.height, FALLBACK_PAGE.height, 'height'),
            legacySequence: Array.isArray(p.sequence) ? p.sequence.filter(isInteger) : [],
            tiles,
        };
        legacyHeld.push(Array.isArray(p.sequence) ? p.sequence : held(p.sequence) ? 'unreadable' : undefined);
        const source = readSource(p.source, `${where}.source`, issues);
        if (source) page.source = source;
        pages.push(page);
    }
    const hasTile = (page: number, sym: number) => pages[page]?.tiles[sym] !== undefined;

    // ---- the reading order ----
    if (raw.globalSequence !== undefined && !Array.isArray(raw.globalSequence)) {
        issues.push(issueWarning('sequence.not-list', 'globalSequence', 'The reading order is not a list, so it was ignored.'));
    }
    const rawSteps: unknown[] = Array.isArray(raw.globalSequence) ? raw.globalSequence : [];
    if (rawSteps.length > LIMITS.steps) return fail('sequence.too-long', 'globalSequence', `The reading order has more than ${LIMITS.steps} cues.`);
    // Steps, by their place in the file, whose stage or recorded timing could not be read (said once the steps that
    // are kept are numbered).
    const stageUnread: number[] = [];
    const timingUnread: number[] = [];
    const directionUnread: number[] = [];
    const parsed: (DraftStep | null)[] = rawSteps.map((s, i) => {
        if (!isRecord(s) || !isInteger(s.page) || !isInteger(s.sym)) return null;
        const step: DraftStep = { page: s.page, sym: s.sym };
        if (typeof s.id === 'string') step.id = s.id;
        if (isFiniteNumber(s.removalLevel)) step.removalLevel = s.removalLevel;
        else if (held(s.removalLevel)) stageUnread.push(i);
        return step;
    });
    const resolves = parsed.map((s) => s !== null && hasTile(s.page, s.sym));
    /** Pair the step at `i` with the timing the file recorded for it. */
    const pairTiming = (s: DraftStep | null, i: number, t: unknown) => {
        if (!s) return;
        if (timingUnreadable(t)) timingUnread.push(i);
        else if (directionUnreadable(t)) directionUnread.push(i);
        const timing = readTiming(t);
        if (timing) s.timing = timing;
    };

    // ---- recorded timings, tied to the occurrence each belongs to ----
    if (raw.timings !== undefined && !Array.isArray(raw.timings)) {
        issues.push(issueWarning('timings.not-list', 'timings', 'The recorded timings are not a list, so they were ignored.'));
    }
    const rawTimings: unknown[] = Array.isArray(raw.timings) ? raw.timings : [];
    if (rawTimings.length > LIMITS.steps) return fail('timings.too-long', 'timings', `There are more than ${LIMITS.steps} recorded timings.`);

    const stepIds = parsed.map((s) => s?.id);
    const timingIds = rawTimings.map((t) => (isRecord(t) && typeof t.id === 'string' ? t.id : undefined));
    const stepIdSet = new Set(stepIds.filter((id): id is string => id !== undefined));
    const byId = rawTimings.length > 0 && rawSteps.length > 0
        && idsUsable('occurrence', stepIds) && idsUsable('occurrence', timingIds)
        && timingIds.every((id) => stepIdSet.has(id as string));

    const validCount = resolves.filter(Boolean).length;
    if (byId) {
        const timingOf = new Map<string, unknown>();
        rawTimings.forEach((t, i) => timingOf.set(timingIds[i] as string, t));
        parsed.forEach((s, i) => {
            if (s?.id !== undefined && timingOf.has(s.id)) pairTiming(s, i, timingOf.get(s.id));
        });
    } else if (rawSteps.length > 0) {
        // Timings are written one per step, in the order of the steps. A file whose
        // list is exactly as long as its VALID steps was written from the playable
        // list, with the broken steps already gone, and pairs with those instead.
        const pairWithValid = rawTimings.length === validCount && validCount < rawSteps.length;
        if (pairWithValid) {
            let k = 0;
            parsed.forEach((s, i) => {
                if (!resolves[i] || !s) return;
                pairTiming(s, i, rawTimings[k++]);
            });
        } else {
            parsed.forEach((s, i) => {
                if (i < rawTimings.length) pairTiming(s, i, rawTimings[i]);
            });
            if (rawTimings.length > rawSteps.length) {
                issues.push(issueWarning('timings.extra', 'timings', extraTimings(rawTimings.length - rawSteps.length)));
            }
        }
    }

    let steps: DraftStep[] = parsed.filter((s, i): s is DraftStep => s !== null && resolves[i]);
    const droppedCount = rawSteps.length - steps.length;
    if (droppedCount > 0) {
        issues.push(issueWarning('sequence.invalid-steps', 'globalSequence', droppedCount === 1
            ? 'A cue was left out, with its recorded timing: it pointed at a tile that does not exist.'
            : `${droppedCount} cues were left out, with their recorded timings: they pointed at tiles that do not exist.`));
    }
    // Cues as a person counts them: the kept ones, from 1. A cue that was left out is said above, with its timing.
    const keptNumber = new Map<number, number>();
    parsed.forEach((s, i) => { if (s !== null && resolves[i]) keptNumber.set(i, keptNumber.size + 1); });
    const kept = (at: number[]) => at.map((i) => keptNumber.get(i)).filter((n): n is number => n !== undefined);
    sayTimings(issues, 'timings', kept(timingUnread), kept(directionUnread));
    const stages = kept(stageUnread);
    if (stages.length > 0) {
        issues.push(issueWarning('steps.stage', 'globalSequence', stages.length === 1
            ? `${cuesNamed(stages)} now shows at every stage: its stage could not be read.`
            : `${cuesNamed(stages)} now show at every stage: their stages could not be read.`));
    }

    // ---- the round loop ----
    // A loop that cannot be read is cleared whole, never left with one end: a loop with only one end set is another loop.
    const rr = isRecord(raw.round) ? raw.round : undefined;
    const roundUnread = held(raw.round) && (!rr || [rr.start, rr.end].some((v) => held(v) && !isInteger(v)));
    const round = roundUnread
        ? { start: -1, end: -1 }
        : { start: rr && isInteger(rr.start) ? rr.start : -1, end: rr && isInteger(rr.end) ? rr.end : -1 };
    if (roundUnread) issues.push(issueWarning('round.invalid', 'round', 'The round loop could not be read, so it was cleared.'));
    const roundSet = round.start !== -1 || round.end !== -1;

    // No usable reading order in the file: an older per-page order, or none at all.
    // Timings recorded against steps that were all unusable belong to nothing here.
    if (steps.length === 0) {
        const claimed = Array.isArray(raw.globalSequence) ? rawSteps.length > 0 : raw.globalSequence !== undefined;
        const unpaired = claimed ? [] : rawTimings;
        const legacyOf = (p: DraftPage) => (p.legacySequence ?? []).filter((i) => p.tiles[i] !== undefined);
        const effective = effectiveOrder(pages);
        let order: { page: number; sym: number }[] | null = null;
        legacyHeld.forEach((list, pi) => {
            if (list === 'unreadable') {
                issues.push(issueWarning('sequence.legacy-invalid', `pages[${pi}].sequence`,
                    `Page ${pi + 1}'s reading order (from an older version) could not be read, so its tiles play in page order.`));
            } else if (Array.isArray(list)) {
                const lost = list.length - legacyOf(pages[pi]).length;
                if (lost > 0) {
                    issues.push(issueWarning('sequence.legacy-invalid', `pages[${pi}].sequence`,
                        `Page ${pi + 1}'s reading order (from an older version) named ${lost === 1 ? 'a tile' : `${lost} tiles`} the page does not have; ${lost === 1 ? 'it was' : 'they were'} left out.`));
                }
            }
        });
        if (pages.some((p) => legacyOf(p).length > 0)) {
            // A page nobody ordered still has its tiles in the song, in page order,
            // exactly as the version that wrote the file played it (KD53).
            order = [];
            pages.forEach((p, page) => {
                const own = legacyOf(p);
                if (own.length > 0) own.forEach((sym) => order!.push({ page, sym }));
                else p.tiles.forEach((_, sym) => order!.push({ page, sym }));
            });
            issues.push(issueWarning('sequence.legacy', 'pages', 'This project has the reading order of an older version, kept page by page. It was brought up to date.'));
        } else {
            // An order nobody set stays unset unless something recorded needs steps to live on.
            const timed = unpaired.slice(0, effective.length).some((t) => readTiming(t) !== undefined);
            if (timed || roundSet) order = effective;
        }
        if (order) {
            const unread: number[] = [];
            const undirected: number[] = [];
            steps = order.map((o, i) => {
                const step: DraftStep = { page: o.page, sym: o.sym };
                if (i < unpaired.length) {
                    if (timingUnreadable(unpaired[i])) unread.push(i + 1);
                    else if (directionUnreadable(unpaired[i])) undirected.push(i + 1);
                }
                const t = i < unpaired.length ? readTiming(unpaired[i]) : undefined;
                if (t) step.timing = t;
                return step;
            });
            sayTimings(issues, 'timings', unread, undirected);
            const beyond = unpaired.slice(order.length).filter((t) => readTiming(t) !== undefined).length;
            if (beyond > 0) issues.push(issueWarning('timings.extra', 'timings', extraTimings(beyond)));
        }
    }

    // ---- settings ----
    const settings = {
        style: normalizeStyle(raw.styleConfig, issues),
        grid: normalizeGrid(raw.gridConfig, issues),
        scaffold: normalizeScaffold(raw.scaffold, issues),
        latencyOffset: normalizeLatency(raw.latencyOffset, issues),
        ...(typeof raw.currentView === 'string' ? { view: raw.currentView } : {}),
    };

    // ---- assets ----
    const assets: AssetRecord[] = [];
    if (raw.assets !== undefined && !Array.isArray(raw.assets)) {
        issues.push(issueWarning('assets.not-list', 'assets', 'The list of assets is not a list, so it was ignored.'));
    } else if (Array.isArray(raw.assets)) {
        raw.assets.forEach((a, i) => {
            const rec = readAssetRecord(a);
            if (rec) assets.push(rec);
            else issues.push(issueWarning('assets.record', `assets[${i}]`, 'An asset record is not valid and was left out.'));
        });
    }
    const audio: ModelAudio = {};
    if (isRecord(raw.audio)) {
        if (isAssetId(raw.audio.full)) audio.full = raw.audio.full;
        else if (held(raw.audio.full)) issues.push(issueWarning('audio.invalid', 'audio.full', 'The record of the full song is not valid and was left out.'));
        if (isAssetId(raw.audio.backing)) audio.backing = raw.audio.backing;
        else if (held(raw.audio.backing)) issues.push(issueWarning('audio.invalid', 'audio.backing', 'The record of the backing track is not valid and was left out.'));
    } else if (raw.audio !== undefined) {
        issues.push(issueWarning('audio.invalid', 'audio', 'The record of the audio tracks is not valid and was left out.'));
    }

    if (held(raw.songTitle) && typeof raw.songTitle !== 'string') {
        issues.push(issueWarning('title.invalid', 'songTitle', "The song's title could not be read, so it is blank."));
    }
    if (held(raw.mode) && typeof raw.mode !== 'string') {
        issues.push(issueWarning('mode.invalid', 'mode', 'The kind of project could not be read, so it opens as a karaoke project.'));
    }
    const draft: ProjectDraft = {
        title: str(raw.songTitle),
        mode: typeof raw.mode === 'string' && raw.mode !== '' ? raw.mode : 'karaoke',
        pages,
        steps,
        round,
        settings,
        names: readNames(raw.sourceFiles, issues),
        assets,
        audio,
    };
    if (isRecord(raw.ids)) draft.ids = readCounters(raw.ids);
    const resources = readResources(raw.resources, issues);
    if (resources && resources.length > 0) draft.resources = resources;
    const alignment = readAlignment(raw.timing, issues);
    if (alignment) draft.alignment = alignment;
    const versions = readVersions(raw.versions, issues);
    if (versions) draft.versions = versions;
    return { draft, issues, from };
}
