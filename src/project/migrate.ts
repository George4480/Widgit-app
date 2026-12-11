// Any saved file as the canonical model. Pure: it reads nothing but its argument.

import { buildModel } from './draft';
import { hasErrors, type Issue } from './issues';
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
    return { ok: true, model: built.model, issues: [...parsed.issues, ...built.issues], from: parsed.from };
}

/** Any saved file as a file of the current format; null if it cannot be a project. */
export function upgrade(raw: unknown, opts: SerializeOptions): SaveFile | null {
    const result = migrate(raw);
    return result.ok ? serialize(result.model, opts) : null;
}
