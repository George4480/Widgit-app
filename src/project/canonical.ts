// "The same project", defined once.
//
// Two saved files of one project differ in small ways that mean nothing: the
// moment each was written, the names its files had on the day. `canonical` removes
// exactly those and puts the rest in a fixed order, so two files can be compared
// as text. The migration suite, the compatibility check, the package round trip
// and the built-in sets all call this, and nothing else decides what "the same"
// means.

import { hasOwn, isRecord, type Json } from './guards';

/**
 * Paths removed before comparing. A path is written with dots, and `*` stands for
 * any one key or position. Everything not listed here counts as part of the
 * project, including the ids and the version.
 */
export const VOLATILE: readonly string[] = [
    'date',                // when the file was written
    'sourceFiles',         // the names the source files had (the files are identified by content)
    'assets.*.name',       // the same, in the asset records
];

const matchesAny = (path: readonly string[], patterns: readonly string[]): boolean =>
    patterns.some((pattern) => {
        const parts = pattern.split('.');
        return parts.length === path.length && parts.every((part, i) => part === '*' || part === path[i]);
    });

function walk(value: unknown, path: string[], volatile: readonly string[]): Json | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    switch (typeof value) {
        case 'boolean':
        case 'string':
            return value;
        case 'number':
            // JSON has no NaN or Infinity (they are written as null) and no -0.
            return Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : null;
        case 'object':
            break;
        default:
            throw new TypeError(`canonical: ${typeof value} at ${path.join('.') || '(root)'} is not project data`);
    }
    if (Array.isArray(value)) {
        // An array position can be a volatile path segment too, so each element is walked with its index.
        return value.map((item, i) => {
            const p = [...path, String(i)];
            if (matchesAny(p, volatile)) return null;
            return walk(item, p, volatile) ?? null;
        });
    }
    if (!isRecord(value)) throw new TypeError(`canonical: object at ${path.join('.') || '(root)'} is not plain data`);
    const entries: [string, Json][] = [];
    for (const key of Object.keys(value).sort()) {
        const p = [...path, key];
        if (matchesAny(p, volatile)) continue;
        const v = walk(value[key], p, volatile);
        if (v !== undefined) entries.push([key, v]);
    }
    // fromEntries defines each key as data, so a key called "__proto__" stays a key.
    return Object.fromEntries(entries) as Json;
}

/** The value with volatile paths removed, keys in order, numbers as JSON writes them, `undefined` gone. */
export function canonical(value: unknown, volatile: readonly string[] = VOLATILE): Json {
    return walk(value, [], volatile) ?? null;
}

export function canonicalString(value: unknown, volatile: readonly string[] = VOLATILE): string {
    return JSON.stringify(canonical(value, volatile));
}

export function sameProject(a: unknown, b: unknown, volatile: readonly string[] = VOLATILE): boolean {
    return canonicalString(a, volatile) === canonicalString(b, volatile);
}

/**
 * Where two projects differ, as paths, for a failing test to print. Empty when they are the
 * same, and only then: a field that is null in one and missing in the other is a difference
 * (sameProject counts it as one), shown as `(missing)`.
 */
export function differences(a: unknown, b: unknown, volatile: readonly string[] = VOLATILE, limit = 20): string[] {
    const out: string[] = [];
    const show = (v: Json | undefined): string => (v === undefined ? '(missing)' : (JSON.stringify(v) ?? '').slice(0, 80));
    const visit = (x: Json | undefined, y: Json | undefined, path: string) => {
        if (out.length >= limit) return;
        if (x === undefined && y === undefined) return;
        if (x !== undefined && y !== undefined && JSON.stringify(x) === JSON.stringify(y)) return;
        if (Array.isArray(x) && Array.isArray(y)) {
            const n = Math.max(x.length, y.length);
            for (let i = 0; i < n; i++) visit(x[i] ?? null, y[i] ?? null, `${path}[${i}]`);
            if (x.length !== y.length) out.push(`${path}.length: ${x.length} vs ${y.length}`);
            return;
        }
        if (isRecord(x) && isRecord(y)) {
            for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
                visit(hasOwn(x, key) ? (x[key] as Json) : undefined, hasOwn(y, key) ? (y[key] as Json) : undefined, path ? `${path}.${key}` : key);
            }
            return;
        }
        out.push(`${path || '(root)'}: ${show(x)} vs ${show(y)}`);
    };
    visit(canonical(a, volatile), canonical(b, volatile), '');
    return out.slice(0, limit);
}
