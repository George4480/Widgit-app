// What the project modules report about a file. An error means the file cannot be
// turned into a project and nothing may be changed; a warning means it can, with
// something repaired or left out. Every issue names where in the file it is, so a
// message can say which part is at fault.

export type IssueLevel = 'error' | 'warning';

export interface Issue {
    level: IssueLevel;
    /** Stable machine-readable name, for tests and for the host to choose its wording. */
    code: string;
    /** Where in the file, as a path such as `pages[1].symbols[3]`; empty for the file as a whole. */
    path: string;
    /** A sentence a person can read. */
    message: string;
}

export const issueError = (code: string, path: string, message: string): Issue => ({ level: 'error', code, path, message });
export const issueWarning = (code: string, path: string, message: string): Issue => ({ level: 'warning', code, path, message });

export const hasErrors = (issues: readonly Issue[]): boolean => issues.some((i) => i.level === 'error');
export const errorsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.level === 'error');
export const warningsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.level === 'warning');
