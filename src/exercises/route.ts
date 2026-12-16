// Where the Resources page is, by its address's hash: an area's activities (#pitch), an activity's levels in a look
// (#pitch/perception/bells), or a level being played (#pitch/perception/bells/2). Every screen has its own address, so
// the browser's Back and Forward step through them, and a teacher can keep a link to one activity at one level.
//
// Pure: reading and writing addresses only.

import { ACTIVITIES, activityOf, levelsOf, type Area, type Kind, type Look } from './model';

export interface Route {
    readonly area: Area;
    readonly kind?: Kind;
    readonly look?: Look;
    /** A level, counted from 1. */
    readonly level?: number;
}

const AREAS = Object.keys(ACTIVITIES) as Area[];

/**
 * The route an address's hash asks for. Anything it cannot use is dropped from there on (an unknown activity gives
 * the area's activities, an unknown look the activity's first, a level out of range the levels), and an unknown area is
 * Rhythm's, as the page always was.
 */
export function routeOf(hash: string): Route {
    let text = hash.replace(/^#/, '');
    try { text = decodeURIComponent(text); } catch { /* a malformed escape is read as it is */ }
    const [a, k, l, n] = text.toLowerCase().split('/');
    const area: Area = AREAS.includes(a as Area) ? (a as Area) : 'rhythm';
    const activity = k === undefined ? undefined : activityOf(area, k);
    if (!activity) return { area };
    const look = activity.looks.includes(l as Look) ? (l as Look) : undefined;
    if (!look) return { area, kind: activity.kind };
    const levels = levelsOf(area, activity.kind, look);
    const level = /^\d+$/.test(n ?? '') ? Number(n) : NaN;
    return level >= 1 && level <= levels.length ? { area, kind: activity.kind, look, level } : { area, kind: activity.kind, look };
}

/** The hash of a route. */
export function hashOf(route: Route): string {
    return '#' + [route.area, route.kind, route.kind && route.look, route.kind && route.look && route.level].filter((x) => x !== undefined && x !== '').join('/');
}
