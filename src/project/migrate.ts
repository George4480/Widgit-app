// Any saved file as the canonical model. Pure: it reads nothing but its argument.

import { buildModel } from './draft';
import { hasErrors, issueWarning, type Issue } from './issues';
import { canonOnSong, offSongNote } from './marks';
import { parseSave } from './parse';
import type { ProjectModel } from './model';
import { serialize, type SerializeOptions } from './serialize';
import type { SaveFile } from './file';

export type MigrateResult =
    | { ok: true; model: ProjectModel; issues: Issue[]; from: string }
    | { ok: false; issues: Issue[] };

/**
 * Any saved file (every version there has been) as the canonical model. Pure: it
 * reads nothing but its argument. A file that cannot be a project comes back as
 * `ok: false` with the reasons; anything repairable is repaired and reported in
 * `issues`.
 */
export function migrate(raw: unknown): MigrateResult {
    const parsed = parseSave(raw);
    if (!parsed.draft || hasErrors(parsed.issues)) return { ok: false, issues: parsed.issues };
    const built = buildModel(parsed.draft);
    const issues = [...parsed.issues, ...built.issues];
    return { ok: true, model: canonChecked(built.model, issues), issues, from: parsed.from };
}

/** How many tiles the song has: its steps, or, with no order set, every tile page by page. */
export const songLength = (model: ProjectModel): number =>
    model.sequence.length || model.pages.reduce((n, page) => n + page.tiles.length, 0);

/**
 * The canon's marks in use, checked against the song as the file opens (KD76): a mark on no tile of the song is
 * cleared and said, never moved to a tile the teacher did not choose. Only as a file opens: after that, an edit's own
 * rules keep the marks with their tiles (followCanon).
 */
function canonChecked(model: ProjectModel, issues: Issue[]): ProjectModel {
    const style = model.settings.style;
    const length = songLength(model);
    const { marks, cleared } = canonOnSong(
        { entries: style.canonEntries, starts: style.canonStarts, ends: style.canonEnds, loopStart: style.canonLoopStart, loopEnd: style.canonLoopEnd },
        { on: style.canonEnabled, voices: style.canonVoices, phrasesOn: style.canonPhrasesEnabled },
        length,
    );
    if (!cleared.length) return model;
    for (const c of cleared) {
        const path = c.mark === 'entry' ? `styleConfig.canonEntries[${c.voice - 2}]`
            : c.mark === 'phrase' ? `styleConfig.canonStarts[${c.voice - 2}]`
                : 'styleConfig.canonLoopStart';
        issues.push(issueWarning(`canon.${c.mark}`, path, offSongNote(c, length)));
    }
    const kept = { ...style, canonEntries: marks.entries, canonStarts: marks.starts, canonEnds: marks.ends, canonLoopStart: marks.loopStart, canonLoopEnd: marks.loopEnd };
    return { ...model, settings: { ...model.settings, style: kept } };
}

/** Any saved file as a file of the current format; null if it cannot be a project. */
export function upgrade(raw: unknown, opts: SerializeOptions): SaveFile | null {
    const result = migrate(raw);
    return result.ok ? serialize(result.model, opts) : null;
}
