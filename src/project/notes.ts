// What a person is told about a file as it opens, when part of it could not be used.
// Pure: it reads the issues a load reports and writes the sentence for the alert.

import type { Issue } from './issues';

/** The host could not read a tile's picture, and put a placeholder where it was. */
export const UNREADABLE_PICTURE = 'tile.picture-unreadable';

/** Where an issue is, as a person counts: "tile 2 of page 1". Null for a path that names no tile. */
function tileOf(issue: Issue): string | null {
    const m = /^pages\[(\d+)\]\.symbols\[(\d+)\]/.exec(issue.path);
    return m ? `tile ${Number(m[2]) + 1} of page ${Number(m[1]) + 1}` : null;
}

/**
 * The sentence for the tiles whose picture could not be read, or null when there are
 * none: it names up to three and counts the rest, and says what to do about it.
 */
export function lostPicturesNote(issues: readonly Issue[]): string | null {
    const spots = issues.filter((i) => i.code === UNREADABLE_PICTURE).map(tileOf).filter((t): t is string => t !== null);
    if (spots.length === 0) return null;
    const shown = spots.slice(0, 3);
    const rest = spots.length - shown.length;
    const list = rest > 0
        ? `${shown.join(', ')} and ${rest} more`
        : shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
    return spots.length === 1
        ? `The picture on ${list} could not be read, so a placeholder was put there. To put the picture back, select the tile in the Define view and use "Add your own image as a tile".`
        : `The pictures on ${list} could not be read, so placeholders were put there. To put each picture back, select its tile in the Define view and use "Add your own image as a tile".`;
}
