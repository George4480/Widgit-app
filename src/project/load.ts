// Loading a project, in two steps that can never leave it half done.
//
//   1. PREPARE. The file is parsed, checked, and brought up to the current
//      format (all pure), then the host builds the whole project in memory:
//      decoded pictures, page backdrops, the flat list. Nothing the host already
//      has open is touched. Any failure, in any step, stops here.
//   2. COMMIT. The host swaps the prepared project in, in one synchronous step
//      with nothing left to fail.
//
// So a file that cannot be loaded changes nothing: the open project, its undo
// history and its audio are exactly as they were (KD32).
//
// Every consumer goes through `loadProject`: the See Song page when a file is
// chosen, the tests, and later the built-in sets and the package reader. None of
// them clicks a file input or reproduces the upload screen; each supplies a
// host, the thin adapter between the model and whatever it is loading into.

import type { AssetStore } from '../assets/store';
import { hasErrors, issueError, type Issue } from './issues';
import { migrate } from './migrate';
import type { ProjectModel } from './model';

/** What a load may be given: the text of a project file, its bytes, or JSON already parsed. */
export type LoadSource = string | Uint8Array | ArrayBuffer | { json: unknown };

export interface LoadContext {
    /** The originals the project may refer to, held as they were imported. */
    store: AssetStore;
    /** Warnings found in the file: things repaired or left out. */
    issues: readonly Issue[];
    /** The format version the file says it is. */
    from: string;
    /**
     * Say that building the project meant repairing something, such as a picture the
     * host could not read and replaced. A reported warning comes back in the issues of
     * a load that succeeds; a load that fails reports nothing, because nothing opened.
     */
    report(issue: Issue): void;
}

export interface ProjectHost<Candidate> {
    /**
     * Build everything the project needs without touching the open one: no state
     * assigned, no element updated. Resolves with a candidate, or rejects (the
     * load is then refused and nothing has changed).
     */
    prepare(model: ProjectModel, ctx: LoadContext): Promise<Candidate>;
    /** Make the candidate the open project. Synchronous; it must not be able to fail half way. */
    commit(candidate: Candidate, ctx: LoadContext): void;
}

export type LoadStage = 'read' | 'parse' | 'validate' | 'prepare' | 'commit';

export type LoadOutcome =
    | { ok: true; model: ProjectModel; issues: Issue[]; from: string }
    | { ok: false; stage: LoadStage; issues: Issue[] };

const decoder = new TextDecoder('utf-8');

type JsonSource = { json: unknown };

const isJsonSource = (source: LoadSource): source is JsonSource =>
    typeof source === 'object' && source !== null && !(source instanceof Uint8Array) && !(source instanceof ArrayBuffer);

function readText(source: string | Uint8Array | ArrayBuffer): string {
    if (typeof source === 'string') return source;
    return decoder.decode(source instanceof Uint8Array ? source : new Uint8Array(source));
}

const fail = (stage: LoadStage, issues: Issue[]): LoadOutcome => ({ ok: false, stage, issues });

function failure(stage: LoadStage, code: string, message: string, issues: Issue[] = []): LoadOutcome {
    return fail(stage, [...issues, issueError(code, '', message)]);
}

function reasonOf(e: unknown): string {
    return e instanceof Error && e.message ? e.message : String(e);
}

export async function loadProject<Candidate>(
    source: LoadSource,
    store: AssetStore,
    host: ProjectHost<Candidate>,
): Promise<LoadOutcome> {
    // 1. parse
    let raw: unknown;
    if (isJsonSource(source)) {
        raw = source.json;
    } else {
        let text: string;
        try {
            text = readText(source);
        } catch (e) {
            return failure('read', 'file.unreadable', `The file could not be read (${reasonOf(e)}).`);
        }
        try {
            raw = JSON.parse(text);
        } catch {
            return failure('parse', 'file.not-json', 'The file is not valid JSON, so it is not a project file (it may be cut short or damaged).');
        }
    }

    // 2. validate and migrate
    const migrated = migrate(raw);
    if (!migrated.ok) return fail('validate', migrated.issues);
    if (hasErrors(migrated.issues)) return fail('validate', migrated.issues);
    const reported: Issue[] = [];
    const ctx: LoadContext = { store, issues: migrated.issues, from: migrated.from, report: (issue) => { reported.push(issue); } };

    // 3. prepare: the host builds the project without touching the open one
    let candidate: Candidate;
    try {
        candidate = await host.prepare(migrated.model, ctx);
    } catch (e) {
        return failure('prepare', 'load.prepare-failed', `The project could not be built from the file: ${reasonOf(e)}`, migrated.issues);
    }

    // 4. commit: one synchronous swap
    try {
        host.commit(candidate, ctx);
    } catch (e) {
        return failure('commit', 'load.commit-failed', `The project could not be opened: ${reasonOf(e)}`, migrated.issues);
    }
    return { ok: true, model: migrated.model, issues: [...migrated.issues, ...reported], from: migrated.from };
}
