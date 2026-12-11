// The running app's state, as the model's draft.
//
// The app holds a project by position: tiles on pages, a reading order of
// (page, tile) steps, and a flat list (one entry per step) where the recorded
// timings live. This module turns a plain copy of that state into the draft the
// model is built from, and so into a saved file. It is the one place the rules
// for that translation are written down:
//
// - A recorded timing belongs to the step at the same position in the flat list.
//   The two lists correspond for as long as the app keeps them in step; where one
//   is shorter, the timings it has are paired with the first steps, as every
//   version of the loader has always read them.
// - A reading order nobody set stays unset. If a timing or a round loop was
//   recorded against it, the order is written out in full (every tile, page by
//   page), because a mark needs an occurrence to belong to.
//
// Pure data in, pure data out: nothing here touches the page.

import { effectiveOrder, isUntimed, tidyTiming, type DraftStep, type ProjectDraft } from './draft';
import type { AssetRecord, IdCounters, ModelAudio, ModelSettings, PageSource, SourceNames } from './model';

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
}

export function draftFromSnapshot(s: AppSnapshot): ProjectDraft {
    const hasTiming = s.flat.some((f) => !isUntimed({ start: f.startTime ?? 0, end: f.endTime ?? 0, direction: f.direction ?? '' }));
    const roundSet = s.round.start !== -1 || s.round.end !== -1;

    let steps: DraftStep[];
    if (s.steps.length > 0) {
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

    steps.forEach((step, i) => {
        const f = s.flat[i];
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
    return draft;
}
