export const ABOUT_THE_ROOT_PAGE: Set<string>;
export const CHECKED: RegExp;
export function rootLoads(text: string): { line: number; text: string }[];
export function rootLoadProblems(files: string[], read: (path: string) => string, exempt?: Set<string>): string[];
