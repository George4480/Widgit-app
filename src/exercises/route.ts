// Where the Resources page is, by its address's hash: an area's activities (#pitch), an activity's levels in a look
// (#pitch/perception/bells), or a level being played (#pitch/perception/bells/2). Every screen has its own address, so
// the browser's Back and Forward step through them, and a teacher can keep a link to one activity at one level.
// Pitch's and Notation's levels on the pentatonic scale say so after the look (#pitch/perception/bells/pentatonic and
// #pitch/perception/bells/pentatonic/3); an address that does not say is the whole scale's, as every address was.
//
// Pure: reading and writing addresses only.

import { ACTIVITIES, activityOf, levelsOf, scalesOf, type Area, type Kind, type Look } from './model';

export interface Route {
    readonly area: Area;
    readonly kind?: Kind;
    readonly look?: Look;
    /** The levels on the pentatonic scale. Absent: the whole scale's. */
    readonly scale?: 'pentatonic';
    /** A level, counted from 1. */
    readonly level?: number;
}

const AREAS = Object.keys(ACTIVITIES) as Area[];

/**
 * The route an address's hash asks for. Anything it cannot use is dropped from there on (an unknown activity gives
 * the area's activities, an unknown look the activity's first, a level out of range the levels), and an unknown area is
 * Rhythm's, as the page always was. "pentatonic" is read only where the area has that scale: anywhere else it is a level
 * that cannot be used.
 */
export function routeOf(hash: string): Route {
    let text = hash.replace(/^#/, '');
    try { text = decodeURIComponent(text); } catch { /* a malformed escape is read as it is */ }
    const [a, k, l, ...rest] = text.toLowerCase().split('/');
    const area: Area = AREAS.includes(a as Area) ? (a as Area) : 'rhythm';
    const activity = k === undefined ? undefined : activityOf(area, k);
    if (!activity) return { area };
    const look = activity.looks.includes(l as Look) ? (l as Look) : undefined;
    if (!look) return { area, kind: activity.kind };
    const five = rest[0] === 'pentatonic' && scalesOf(area).includes('pentatonic');
    const n = five ? rest[1] : rest[0];
    const levels = levelsOf(area, activity.kind, look, five ? 'pentatonic' : 'whole');
    const level = /^\d+$/.test(n ?? '') ? Number(n) : NaN;
    const to: Route = five ? { area, kind: activity.kind, look, scale: 'pentatonic' } : { area, kind: activity.kind, look };
    return level >= 1 && level <= levels.length ? { ...to, level } : to;
}

/** The hash of a route. */
export function hashOf(route: Route): string {
    const look = route.kind && route.look;
    return '#' + [route.area, route.kind, look, look && route.scale, look && route.level].filter((x) => x !== undefined && x !== '').join('/');
}
