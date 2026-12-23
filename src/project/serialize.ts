// The model as a saved file. The only writer of the format: the app's Save, the
// package writer and the tests all come through here, so a file is the same
// whichever way it was reached.

import { effectiveOrder, toDraft } from './draft';
import type { SaveFile, SaveFilePage, SaveFileStep, SaveFileTiming } from './file';
import { APP_NAME, formatOf, type ProjectModel } from './model';

export interface SerializeOptions {
    /** When the file is written (an ISO date). It is the one field of a file that differs between two saves of the same project. */
    date: string;
}

export function serialize(model: ProjectModel, opts: SerializeOptions): SaveFile {
    const d = toDraft(model);

    const globalSequence: SaveFileStep[] = d.steps.map((s) => {
        const step: SaveFileStep = { id: s.id, page: s.page, sym: s.sym };
        if (s.removalLevel !== undefined) step.removalLevel = s.removalLevel;
        return step;
    });
    // One timing per step. With no order set there are no steps to hang them on, so
    // one empty timing per tile, as the app has always written for that case.
    const timings: SaveFileTiming[] = d.steps.length > 0
        ? d.steps.map((s) => ({ id: s.id, st: s.timing?.start ?? 0, et: s.timing?.end ?? 0, dir: s.timing?.direction ?? '' }))
        : effectiveOrder(d.pages).map(() => ({ st: 0, et: 0, dir: '' }));

    const pages: SaveFilePage[] = d.pages.map((p, pageIndex) => {
        const page: SaveFilePage = {
            pageIndex,
            width: p.width,
            height: p.height,
            symbols: p.tiles.map((t) => ({
                id: t.id as string,
                x: t.x,
                y: t.y,
                width: t.width,
                height: t.height,
                direction: '',
                startTime: 0,
                endTime: 0,
                customImageBase64: t.picture ?? '',
            })),
            sequence: [...(p.legacySequence ?? [])],
        };
        if (p.source) page.source = { ...p.source };
        return page;
    });

    const file: SaveFile = {
        app: APP_NAME,
        version: formatOf(d),
        date: opts.date,
        songTitle: d.title,
        mode: d.mode,
        sourceFiles: { ...d.names, imageNames: [...d.names.imageNames] },
        styleConfig: d.settings.style,
        gridConfig: d.settings.grid,
        scaffold: d.settings.scaffold,
        latencyOffset: d.settings.latencyOffset,
        ...(d.settings.view !== undefined ? { currentView: d.settings.view } : {}),
        globalSequence,
        timings,
        round: { start: d.round.start, end: d.round.end },
        pages,
        ids: { ...(d.ids as { tile: number; occurrence: number }) },
    };
    if (d.assets && d.assets.length > 0) file.assets = d.assets.map((a) => ({ ...a }));
    if (d.audio && (d.audio.full !== undefined || d.audio.backing !== undefined)) file.audio = { ...d.audio };
    if (d.resources && d.resources.length > 0) file.resources = JSON.parse(JSON.stringify(d.resources));
    if (d.alignment) file.timing = { alignment: { ...d.alignment, checkedHashes: { ...d.alignment.checkedHashes } } };
    if (d.versions) file.versions = d.versions;   // the draft's record is already a copy of the model's (toDraft)
    return file;
}
