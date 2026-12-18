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
//
// Pure data in, pure data out: nothing here touches the page.

import { effectiveOrder, isUntimed, tidyTiming, type DraftStep, type ProjectDraft } from './draft';
import type { AssetRecord, IdCounters, ModelAudio, ModelSettings, PageSource, SourceNames } from './model';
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
}

/**
 * The entry of the flat list each step was timed with, step by step (undefined for
 * a step with none). By id where the entries carry one, otherwise by position.
 */
function entriesOfSteps(s: AppSnapshot, steps: readonly DraftStep[], drawn: boolean): (StateTiming | undefined)[] {
    const stepKey = (step: DraftStep): string | undefined => (drawn ? step.id : s.pages[step.page]?.tiles[step.sym]?.id);
    const entryKey = (f: StateTiming): string | undefined => (drawn ? f.occurrence : f.tile);
    if (!s.flat.some((f) => entryKey(f)) || !steps.some((step) => stepKey(step))) {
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

    const draft: ProjectDraft = {
        title: s.title,
        mode: s.mode,
        pages: s.pages.map((p) => ({
            width: p.width,
            height: p.height,
            ...(p.source ? { source: { ...p.source } } : {}),
            legacySequence: [...p.legacySequence],
            tiles: p.tiles.map((t) => ({
                ...(t.id !== undefined ? { id: t.id } : {}),
                x: t.x, y: t.y, width: t.width, height: t.height,
                ...(t.picture ? { picture: t.picture } : {}),
            })),
        })),
        steps,
        round: { start: s.round.start, end: s.round.end },
        settings: s.settings,
        names: { ...s.names, imageNames: [...s.names.imageNames] },
        ids: { ...s.ids },
    };
    if (s.assets) draft.assets = s.assets.map((a) => ({ ...a }));
    if (s.audio) draft.audio = { ...s.audio };
    if (s.resources && s.resources.length > 0) draft.resources = JSON.parse(JSON.stringify(s.resources));
    return draft;
}
