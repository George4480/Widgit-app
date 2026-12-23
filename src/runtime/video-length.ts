// How long a video will be and where its sound ends, in the page's words.
//
// A video runs as long as its sound or its pictures, whichever is longer: a canon's or a late tile's pictures can go
// on after the song has ended, and then the video ends in pictures with no sound. Nothing is played to fill that time.
// The owner, 22 December 2026: "Make the time and audio tail explicit. Do not invent audio or silently truncate the
// performance." So the page says both before a video is made: the Result view's lines beside the video buttons
// (index.tsx, showVideoLength) are written here. They are short, because they sit under the Quality buttons and take
// no room of their own. Plain arithmetic and words, so it is tested without a browser.

/** One video a button makes: its name on the page, how long it runs, and where its sound ends. */
export interface VersionLength {
    name: string;
    videoSec: number;
    soundSec: number;
}

/** The video of one version: as long as its sound or its pictures, whichever is longer. */
export function versionLength(name: string, soundSec: number, picturesSec: number): VersionLength {
    return { name, videoSec: Math.max(soundSec, picturesSec), soundSec };
}

/** Tenths of a second: what the page tells a length to. */
const tenths = (sec: number): number => Math.round(sec * 10);

/** "35.5 s", "30 s", "1 min 5 s", "3 min": to a tenth of a second, and no tenth or seconds where there are none. */
export function secondsWords(sec: number): string {
    const t = Math.max(0, tenths(sec));
    const min = Math.floor(t / 600);
    const rest = (t - min * 600) / 10;
    if (min === 0) return `${rest} s`;
    return rest === 0 ? `${min} min` : `${min} min ${rest} s`;
}

/** How long after its sound a video's pictures go on, in tenths: nothing where the sound lasts as long as it. */
const tail = (v: VersionLength): number => tenths(v.videoSec) - tenths(v.soundSec);

export interface LengthWords {
    /** How long the video will be: always said. */
    length: string;
    /** Where the sound ends, and that pictures go on after it: empty where every video's sound lasts as long as it. */
    tail: string;
    /** More on the same, for whoever points at the lines: that the preview cannot show what comes after the sound. */
    more: string;
}

/** The preview plays the song, so it stops where the song's sound does. */
export const PREVIEW_STOPS = 'The preview stops where the sound ends; the video shows the rest.';

/**
 * The page's words for the videos on offer, the Full video first. One length where every video is as long as the
 * rest, else each by name. The sound's end is said only where pictures go on after it: once where every video's sound
 * ends together, else for each by name.
 */
export function lengthWords(versions: readonly VersionLength[]): LengthWords {
    if (versions.length === 0) return { length: '', tail: '', more: '' };
    const same = versions.every((v) => tenths(v.videoSec) === tenths(versions[0].videoSec));
    const length = same
        ? `Video: ${secondsWords(versions[0].videoSec)}`
        : versions.map((v) => `${v.name}: ${secondsWords(v.videoSec)}`).join(' · ');
    const after = versions.filter((v) => tail(v) > 0);
    if (after.length === 0) return { length, tail: '', more: '' };
    const ends = (v: VersionLength) => `ends at ${secondsWords(v.soundSec)}, then ${secondsWords(tail(v) / 10)} of pictures only.`;
    // The videos have one set of pictures, so sounds that end together leave the same pictures after them.
    const alike = versions.every((v) => tenths(v.soundSec) === tenths(versions[0].soundSec));
    return {
        length,
        tail: alike ? `Sound ${ends(versions[0])}` : after.map((v) => `${v.name}: sound ${ends(v)}`).join(' '),
        more: PREVIEW_STOPS,
    };
}
