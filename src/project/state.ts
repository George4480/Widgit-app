// The running app's state, as the model's draft.
//
// The app holds a project by position: tiles on pages, a reading order of
// (page, tile) steps, and a flat list (one entry per step) where the recorded
// timings live. This module turns a plain copy of that state into the draft the
// model is built from, and so into a saved file. It is the one place the rules
// for that translation are written down:
//
// - A recorded timing belongs to the step it was recorded for. Each entry of the
//   flat list says which step it was made from (a drawn order: the step's id) or
//   which tile (an order nobody set, where each tile plays once), and is paired
//   with that step. The app edits the list alongside the steps only while it
//   still matches the page; once it has stopped matching (a tile moved a few
//   pixels, or no order was ever drawn) a Define-view edit leaves it as it was, so
//   pairing by position would put a timing on the wrong step. A step with no
//   entry is untimed; an entry whose step has gone is dropped.
// - An entry that says nothing about what it was made from (a list built before
//   the order was drawn, or by an older version) is paired by position, as every
//   version of the loader has always read them. Where one list is shorter, the
//   timings it has are paired with the first steps.
// - A reading order nobody set stays unset. If a timing or a round loop was
//   recorded against it, the order is written out in full (every tile, page by
//   page), because a mark needs an occurrence to belong to.
// - The canon's marks (entries, phrases, ending loop), and with no order drawn
//   the round loop, are places in the flat list. They go with the entry they are
//   on to its step's place in the order the file plays, the way its timing does,
//   or are cleared when its step has gone (src/project/marks.ts). Where the list
//   still matches the order, that changes nothing.
//
// Pure data in, pure data out: nothing here touches the page.

import { effectiveOrder, isUntimed, tidyTiming, type DraftStep, type ProjectDraft } from './draft';
import { followCanon, followRound, type PlaceMap } from './marks';
import { copySource } from './page-box';
import type { AssetRecord, IdCounters, ModelAlignment, ModelAudio, ModelSettings, ModelVersions, PageSource, SourceNames } from './model';
import type { BoardResource } from './resources';

export interface StateTile {
    id?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /** The tile's own picture, as an embedded data URL; absent for a tile that shows its board. */
    picture?: string;
}

export interface StatePage {
    width: number;
    height: number;
    /** The per-page order older versions wrote, kept as it was. */
    legacySequence: number[];
    source?: PageSource;
    tiles: StateTile[];
}

export interface StateStep {
    id?: string;
    page: number;
    sym: number;
    removalLevel?: number;
}

/** One entry of the flat Sync/Result list. */
export interface StateTiming {
    startTime?: number;
    endTime?: number;
    direction?: string;
    /** The id of the step of a drawn order this entry was made from. */
    occurrence?: string;
    /** The id of the source tile this entry was cut from. */
    tile?: string;
}

export interface AppSnapshot {
    title: string;
    mode: string;
    pages: StatePage[];
    /** The reading order. Empty: every tile, page by page. */
    steps: StateStep[];
    /** The flat list, one entry per step in the same order. */
    flat: StateTiming[];
    /** Positions in the reading order, -1 for not set. */
    round: { start: number; end: number };
    settings: ModelSettings;
    names: SourceNames;
    ids: IdCounters;
    assets?: AssetRecord[];
    audio?: ModelAudio;
    /** The music a board made from cards was made with (src/project/resources.ts). */
    resources?: BoardResource[];
    /** The backing track's place against the full track, where one has been accepted (src/project/alignment.ts). */
    alignment?: ModelAlignment | null;
    /** The versions a teacher has made of the song (src/project/versions.ts). */
    versions?: ModelVersions | null;
}

/**
 * The entry of the flat list each step was timed with, step by step (undefined for
 * a step with none). By id where the entries carry one, otherwise by position.
 */
function entriesOfSteps(s: AppSnapshot, steps: readonly DraftStep[], drawn: boolean): (StateTiming | undefined)[] {
    const stepKey = (step: DraftStep): string | undefined => (drawn ? step.id : s.pages[step.page]?.tiles[step.sym]?.id);
    const entryKey = (f: StateTiming): string | undefined => (drawn ? f.occurrence : f.tile);
    if (!pairedByKey(s, steps, drawn)) {
        return steps.map((_, i) => s.flat[i]);
    }
    const byKey = new Map<string, StateTiming>();
    for (const f of s.flat) {
        const key = entryKey(f);
        if (key && !byKey.has(key)) byKey.set(key, f);
    }
    return steps.map((step) => {
        const key = stepKey(step);
        const f = key ? byKey.get(key) : undefined;
        if (key) byKey.delete(key);   // an entry is the timing of one step
        return f;
    });
}

/** Whether the flat list's entries and the steps say what they are, so they are paired by that and not by position. */
function pairedByKey(s: AppSnapshot, steps: readonly DraftStep[], drawn: boolean): boolean {
    const stepKey = (step: DraftStep): string | undefined => (drawn ? step.id : s.pages[step.page]?.tiles[step.sym]?.id);
    const entryKey = (f: StateTiming): string | undefined => (drawn ? f.occurrence : f.tile);
    return s.flat.some((f) => entryKey(f)) && steps.some((step) => stepKey(step));
}

/**
 * Where each place of the flat list is in the list the file plays (`played`), by the pairing its timings go by; undefined
 * for an entry whose step has gone. Null where the entries are paired by position, as the loader has always read a list
 * that does not say what its entries are: then a place stays the place it was.
 */
function placesInPlayed(s: AppSnapshot, played: readonly DraftStep[], drawn: boolean): PlaceMap | null {
    if (!s.flat.length || !pairedByKey(s, played, drawn)) return null;
    const placeOf = new Map<StateTiming, number>();
    entriesOfSteps(s, played, drawn).forEach((f, i) => { if (f) placeOf.set(f, i); });
    return (p) => {
        const f = s.flat[p];
        return f ? placeOf.get(f) : undefined;
    };
}

export function draftFromSnapshot(s: AppSnapshot): ProjectDraft {
    const hasTiming = s.flat.some((f) => !isUntimed({ start: f.startTime ?? 0, end: f.endTime ?? 0, direction: f.direction ?? '' }));
    const roundSet = s.round.start !== -1 || s.round.end !== -1;
    const drawn = s.steps.length > 0;

    let steps: DraftStep[];
    if (drawn) {
        steps = s.steps.map((st) => {
            const step: DraftStep = { page: st.page, sym: st.sym };
            if (st.id !== undefined) step.id = st.id;
            if (st.removalLevel !== undefined) step.removalLevel = st.removalLevel;
            return step;
        });
    } else if (hasTiming || roundSet) {
        steps = effectiveOrder(s.pages).map(({ page, sym }) => ({ page, sym }));
    } else {
        steps = [];
    }

    const entries = entriesOfSteps(s, steps, drawn);
    steps.forEach((step, i) => {
        const f = entries[i];
        if (!f) return;
        const timing = tidyTiming({ start: f.startTime ?? 0, end: f.endTime ?? 0, direction: f.direction ?? '' });
        if (timing) step.timing = timing;
    });

    // The marks go with the entries they are on (see the notes at the top). The file plays its written order, or, when
    // it writes none, every tile page by page.
    const played = steps.length ? steps : effectiveOrder(s.pages).map(({ page, sym }) => ({ page, sym }));
    const place = placesInPlayed(s, played, drawn);
    let settings = s.settings;
    let round = { start: s.round.start, end: s.round.end };
    if (place) {
        // A copy: the snapshot's style is the open project's own.
        const style = s.settings.style;
        const was = {
            entries: style.canonEntries ?? [], starts: style.canonStarts ?? [], ends: style.canonEnds ?? [],
            loopStart: style.canonLoopStart ?? -1, loopEnd: style.canonLoopEnd ?? -1,
        };
        const canon = followCanon(was, place, s.flat.length).marks;
        if (JSON.stringify(canon) !== JSON.stringify(was)) {
            const next = { ...style };
            if (Array.isArray(style.canonEntries)) next.canonEntries = canon.entries;
            if (Array.isArray(style.canonStarts)) next.canonStarts = canon.starts;
            if (Array.isArray(style.canonEnds)) next.canonEnds = canon.ends;
            if (typeof style.canonLoopStart === 'number') next.canonLoopStart = canon.loopStart;
            if (typeof style.canonLoopEnd === 'number') next.canonLoopEnd = canon.loopEnd;
            settings = { ...s.settings, style: next };
        }
        if (!drawn) round = followRound(round, place).round;
    }

    const draft: ProjectDraft = {
        title: s.title,
        mode: s.mode,
        pages: s.pages.map((p) => ({
            width: p.width,
            height: p.height,
            ...(p.source ? { source: copySource(p.source) } : {}),
            legacySequence: [...p.legacySequence],
            tiles: p.tiles.map((t) => ({
                ...(t.id !== undefined ? { id: t.id } : {}),
                x: t.x, y: t.y, width: t.width, height: t.height,
                ...(t.picture ? { picture: t.picture } : {}),
            })),
        })),
        steps,
        round,
        settings,
        names: { ...s.names, imageNames: [...s.names.imageNames] },
        ids: { ...s.ids },
    };
    if (s.assets) draft.assets = s.assets.map((a) => ({ ...a }));
    if (s.audio) draft.audio = { ...s.audio };
    if (s.resources && s.resources.length > 0) draft.resources = JSON.parse(JSON.stringify(s.resources));
    // As the app holds it. Whether it is the project's (made for the two tracks the project is saved with) is the
    // model's to say, in one place: buildModel leaves out one made for other tracks.
    if (s.alignment) draft.alignment = JSON.parse(JSON.stringify(s.alignment));
    if (s.versions) draft.versions = JSON.parse(JSON.stringify(s.versions));
    return draft;
}
