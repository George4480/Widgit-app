// Small type guards shared by the project modules. Files come from anywhere, so
// nothing is assumed about a value until it has passed one of these.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

export function isInteger(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v);
}

export function hasOwn(o: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(o, key);
}
