// The positional form of a project, and the step that turns it into the model.
//
// The running app holds a project by position: a step of the reading order names
// its tile as (page, tile number), and the round loop is a pair of positions. The
// model names things by id. This module is the one place the two meet:
// `buildModel` takes the positional draft and settles ids, drops steps that point
// at nothing, and turns positions into ids; `toDraft` goes back. Files are read
// into a draft (parse.ts) and written from one (serialize.ts), and the See Song
// host builds a draft from its own state to save, so a saved file is the same
// whichever way it was reached.

import { isAssetId, isCounter, newCounters, resolveIds } from './ids';
import { issueWarning, type Issue } from './issues';
import type {
    AssetKind, AssetRecord, IdCounters, ModelAlignment, ModelAudio, ModelOccurrence, ModelPage, ModelRound, ModelSettings, ModelVersions,
    ModelTiming, PageSource, ProjectModel, SourceNames, TileId,
} from './model';
import { alignmentHolds } from './alignment';
import { copySource, pageBoxOf } from './page-box';
import { isFiniteNumber, isInteger, isRecord } from './guards';
import type { BoardResource } from './resources';

export interface DraftTile {
    id?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    picture?: string;
}

export interface DraftPage {
    width: number;
    height: number;
    source?: PageSource;
    legacySequence?: number[];
    tiles: DraftTile[];
}

export interface DraftStep {
    id?: string;
    page: number;
    sym: number;
    removalLevel?: number;
    timing?: ModelTiming;
}

export interface ProjectDraft {
    title: string;
    mode: string;
    pages: DraftPage[];
    /** The reading order by position. Empty means every tile, page by page. */
    steps: DraftStep[];
    /** Positions in the reading order (the effective one when `steps` is empty); -1 for not set. */
    round: { start: number; end: number };
    settings: ModelSettings;
    names: SourceNames;
    assets?: AssetRecord[];
    audio?: ModelAudio;
    ids?: IdCounters;
    /** The music a board made from cards was made with, already checked (src/project/resources.ts). */
    resources?: BoardResource[];
    /** The backing track's place against the full track, already read whole (src/project/alignment.ts). */
    alignment?: ModelAlignment;
    /** The versions a teacher has made of the song, already read whole (src/project/versions.ts). */
    versions?: ModelVersions;
}

export interface BuildResult {
    model: ProjectModel;
    issues: Issue[];
}

export const ASSET_KINDS: readonly AssetKind[] = ['pdf', 'image', 'audio'];

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Every tile of every page, in page order: the reading order nobody has set. */
export function effectiveOrder(pages: readonly { tiles: readonly unknown[] }[]): { page: number; sym: number }[] {
    const out: { page: number; sym: number }[] = [];
    pages.forEach((p, page) => p.tiles.forEach((_, sym) => out.push({ page, sym })));
    return out;
}

/** True for a timing that says nothing: never recorded, and no direction. */
export const isUntimed = (t: ModelTiming | undefined): boolean => !t || (t.start === 0 && t.end === 0 && t.direction === '');

export function tidyTiming(t: ModelTiming | undefined): ModelTiming | undefined {
    if (!t) return undefined;
    const timing: ModelTiming = {
        start: isFiniteNumber(t.start) ? t.start : 0,
        end: isFiniteNumber(t.end) ? t.end : 0,
        direction: typeof t.direction === 'string' ? t.direction : '',
    };
    return isUntimed(timing) ? undefined : timing;
}

/** An asset record from untrusted data, or null if it is not one. */
export function readAssetRecord(raw: unknown): AssetRecord | null {
    if (!isRecord(raw) || !isAssetId(raw.id)) return null;
    if (!(ASSET_KINDS as readonly unknown[]).includes(raw.kind)) return null;
    if (!isInteger(raw.bytes) || raw.bytes < 0) return null;
    const rec: AssetRecord = { id: raw.id, kind: raw.kind as AssetKind, bytes: raw.bytes };
    if (typeof raw.name === 'string') rec.name = raw.name;
    return rec;
}

export function buildModel(draft: ProjectDraft): BuildResult {
    const issues: Issue[] = [];
    const counters: IdCounters = newCounters();
    if (draft.ids) {
        if (isCounter(draft.ids.tile)) counters.tile = draft.ids.tile;
        if (isCounter(draft.ids.occurrence)) counters.occurrence = draft.ids.occurrence;
    }

    // Tiles, with ids. Page by page, tile by tile, so the same project always gets the same ids.
    const given: (string | undefined)[] = [];
    for (const p of draft.pages) for (const t of p.tiles) given.push(t.id);
    const tileRes = resolveIds('tile', given, counters.tile);
    if (tileRes.reset) issues.push(issueWarning('ids.tiles', 'pages', 'The tile ids in this file could not be used and have been reassigned.'));
    counters.tile = tileRes.next;
    let at = 0;
    const tileIds: TileId[][] = [];
    const pages: ModelPage[] = draft.pages.map((p, pi) => {
        const ids: TileId[] = [];
        const tiles = p.tiles.map((t) => {
            const id = tileRes.ids[at++];
            ids.push(id);
            const tile: ModelPage['tiles'][number] = { id, x: t.x, y: t.y, width: t.width, height: t.height };
            if (t.picture) tile.picture = t.picture;
            return tile;
        });
        tileIds.push(ids);
        const page: ModelPage = { width: p.width, height: p.height, legacySequence: [...(p.legacySequence ?? [])], tiles };
        if (p.source) {
            // A page box that is not one whole is not half kept: the page's tiles are placed on the wider page.
            const pageBox = p.source.pageBox === undefined ? undefined : pageBoxOf(p.source.pageBox);
            if (pageBox !== null) page.source = { asset: p.source.asset, page: p.source.page, ...(pageBox ? { pageBox } : {}) };
            else issues.push(issueWarning('source.invalid', `pages[${pi}].source`, 'The record of where this page came from is not valid and was left out.'));
        }
        return page;
    });

    // Steps that point at no tile are dropped, together with anything recorded on them.
    const kept: { step: DraftStep; tile: TileId }[] = [];
    draft.steps.forEach((step, i) => {
        const tile = isInteger(step.page) && isInteger(step.sym) ? tileIds[step.page]?.[step.sym] : undefined;
        if (tile === undefined) {
            issues.push(issueWarning('sequence.dangling', `globalSequence[${i}]`,
                `Cue ${i + 1} was left out: it pointed at a tile that does not exist.`));
        } else {
            kept.push({ step, tile });
        }
    });
    const occRes = resolveIds('occurrence', kept.map((k) => k.step.id), counters.occurrence);
    if (occRes.reset) issues.push(issueWarning('ids.occurrences', 'globalSequence', 'The cue ids in this file could not be used and have been reassigned.'));
    counters.occurrence = occRes.next;
    const sequence: ModelOccurrence[] = kept.map(({ step, tile }, i) => {
        const occ: ModelOccurrence = { id: occRes.ids[i], tile };
        if (isFiniteNumber(step.removalLevel)) occ.removalLevel = step.removalLevel;
        const timing = tidyTiming(step.timing);
        if (timing) occ.timing = timing;
        return occ;
    });

    // The round loop: positions become occurrences. One that points past the end is cleared.
    // A place in the file counts from 0; a person counts cues from 1.
    const cues = sequence.length === 0 ? 'no cues' : `${sequence.length} cue${sequence.length === 1 ? '' : 's'}`;
    const roundAt = (pos: number, which: 'start' | 'end'): string | null => {
        if (pos === -1) return null;
        if (isInteger(pos) && pos >= 0 && pos < sequence.length) return sequence[pos].id;
        issues.push(issueWarning('round.range', 'round', isInteger(pos) && pos >= 0
            ? `The round loop's ${which} was on cue ${pos + 1}, but the song has ${cues}, so it was cleared.`
            : `The round loop's ${which} could not be read, so it was cleared.`));
        return null;
    };
    const round: ModelRound = { start: roundAt(draft.round.start, 'start'), end: roundAt(draft.round.end, 'end') };

    // Assets, and everything that refers to one.
    const byId = new Map<string, AssetRecord>();
    (draft.assets ?? []).forEach((a, i) => {
        const rec = readAssetRecord(a);
        if (!rec) issues.push(issueWarning('assets.record', `assets[${i}]`, 'An asset record is not valid and was left out.'));
        else if (byId.has(rec.id)) issues.push(issueWarning('assets.duplicate', `assets[${i}]`, 'An asset is listed twice; the first entry was kept.'));
        else byId.set(rec.id, rec);
    });
    pages.forEach((p, pi) => {
        if (p.source && !byId.has(p.source.asset)) {
            issues.push(issueWarning('source.unknown-asset', `pages[${pi}].source`, `Page ${pi + 1} names an asset the file does not list, and it was left out.`));
            delete p.source;
        }
        // Only a PDF has a page area to be read wider than: a picture is its own whole.
        if (p.source?.pageBox && byId.get(p.source.asset)?.kind !== 'pdf') {
            issues.push(issueWarning('source.page-box.not-pdf', `pages[${pi}].source`,
                `Page ${pi + 1} is recorded as read wider than its board's page, which only a page of a PDF can be, so the record of where it came from was left out.`));
            delete p.source;
        }
    });
    const audio: ModelAudio = {};
    for (const key of ['full', 'backing'] as const) {
        const id = draft.audio?.[key];
        if (id === undefined) continue;
        if (isAssetId(id) && byId.has(id)) audio[key] = id;
        else issues.push(issueWarning('audio.unknown-asset', `audio.${key}`, `The ${key} track names an asset the file does not list, and it was left out.`));
    }

    const model: ProjectModel = {
        title: draft.title,
        mode: draft.mode,
        pages,
        sequence,
        round,
        settings: clone(draft.settings),
        names: { ...draft.names, imageNames: [...draft.names.imageNames] },
        assets: [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
        audio,
        ids: counters,
    };
    if (draft.resources && draft.resources.length > 0) model.resources = clone(draft.resources);
    // A correction holds for the two tracks it was made for and no others.
    if (draft.alignment) {
        if (alignmentHolds(draft.alignment, audio)) model.alignment = clone(draft.alignment);
        else {
            issues.push(issueWarning('alignment.other-tracks', 'timing.alignment',
                "The backing track's timing correction was made for other tracks than the project's, so it was left out."));
        }
    }
    // A board made from cards has the two tracks the app made for it, and no Reduced vocal version.
    if (draft.versions) {
        if (!model.resources) model.versions = clone(draft.versions);
        else {
            issues.push(issueWarning('versions.made-board', 'versions',
                'A board made from cards has no Reduced vocal version, so the one in this file was left out.'));
        }
    }
    return { model, issues };
}

/** The model as a positional draft: the form the running app and the file both use. */
export function toDraft(model: ProjectModel): ProjectDraft {
    const pos = new Map<TileId, { page: number; sym: number }>();
    model.pages.forEach((p, page) => p.tiles.forEach((t, sym) => pos.set(t.id, { page, sym })));
    const steps: DraftStep[] = model.sequence.map((o) => {
        const where = pos.get(o.tile);
        if (!where) throw new Error(`Occurrence ${o.id} refers to tile ${o.tile}, which the project does not have.`);
        const step: DraftStep = { id: o.id, page: where.page, sym: where.sym };
        if (o.removalLevel !== undefined) step.removalLevel = o.removalLevel;
        if (o.timing) step.timing = { ...o.timing };
        return step;
    });
    const index = new Map<string, number>(model.sequence.map((o, i) => [o.id, i]));
    const position = (id: string | null) => (id === null ? -1 : index.get(id) ?? -1);
    const draft: ProjectDraft = {
        title: model.title,
        mode: model.mode,
        pages: model.pages.map((p) => ({
            width: p.width,
            height: p.height,
            ...(p.source ? { source: copySource(p.source) } : {}),
            legacySequence: [...p.legacySequence],
            tiles: p.tiles.map((t) => ({ id: t.id, x: t.x, y: t.y, width: t.width, height: t.height, ...(t.picture ? { picture: t.picture } : {}) })),
        })),
        steps,
        round: { start: position(model.round.start), end: position(model.round.end) },
        settings: clone(model.settings),
        names: { ...model.names, imageNames: [...model.names.imageNames] },
        assets: model.assets.map((a) => ({ ...a })),
        audio: { ...model.audio },
        ids: { ...model.ids },
    };
    if (model.resources && model.resources.length > 0) draft.resources = clone(model.resources);
    if (model.alignment) draft.alignment = clone(model.alignment);
    if (model.versions) draft.versions = clone(model.versions);
    return draft;
}
