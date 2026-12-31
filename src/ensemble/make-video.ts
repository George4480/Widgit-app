// A video of a piece, made in the browser: the picture of each beat (film.ts) and the piece's own sound (mixerOf), put
// into one file by See Song's renderer (src/render.ts), which this calls and does not change. It is not recorded as the
// piece plays: each frame is drawn for the time it is seen at, so the picture cannot fall behind the sound, and a video
// takes as long as the device needs and no longer.
//
// What is given is a whole file or nothing. Where there is none it is said why, in words for whoever asked for it.

import { SAMPLE_RATE, clamp } from '../exercises/sound';
import { cardPicture, lanePicture, loadLanePictures } from '../lanes/pictures';
import type { Picture } from '../lanes/draw';
import { beatOfFrame, type Arrangement, type Hear } from '../music/arrangement';
import { FastRenderCancelled, hasWebCodecs, pickExportFormat, renderFast, type ExportFormat, type VideoFileKind } from '../render';
import type { mixerOf } from '../teach/arrangement';
import { LOOK, fetched } from './elements';
import { FILM, cardsOfFilm, drawFilm } from './film';
import { drawingAsImage } from './pictures';

/** That a video was not made, and why: its message is for the teacher who asked for it. */
export class NotMade extends Error {
    constructor(why: string) { super(why); this.name = 'NotMade'; }
}
export const NO_WAY = 'This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer.';
const NO_PICTURES = 'A picture could not be fetched, so no video was made. Check the connection and try again.';
const NO_MAKER = 'What makes a video could not be fetched. Check the connection. If it still cannot, press Save and load this page again.';
const STOPPED = 'The video stopped part of the way through, so nothing was saved. Close other tabs and programs, and try again.';
export const FAILED = 'The video could not be made, so nothing was saved. Press Save, load this page again, and try once more.';

const SIZE = { w: FILM.width, h: FILM.height } as const;
/** How much of the file a second of the picture may take, in bits: See Song's own rule for its videos, at this size (exportBitrate, index.tsx). */
const BITRATE: Readonly<Record<VideoFileKind, number>> = { mp4: 7_071_068, webm: 4_525_483 };

let format: Promise<ExportFormat | null> | null = null;
/** The kind of video this browser makes with sound, asked of it once: null where it makes none. */
export const formatHere = (): Promise<ExportFormat | null> => (format ??= hasWebCodecs()
    // (A browser that fails at being asked is taken for one that says no: See Song's own asking has that.)
    ? pickExportFormat(SIZE, { sampleRate: SAMPLE_RATE, channels: 1 }, (kind) => BITRATE[kind])
    : Promise.resolve(null));

/** What a promise gives; or that the making was stopped, as soon as it is. What the promise comes to after that is nobody's. */
function unlessStopped<T>(signal: AbortSignal, coming: Promise<T>): Promise<T> {
    return new Promise((give, fail) => {
        const stop = (): void => fail(new FastRenderCancelled());
        if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
        void coming.then(give, fail).finally(() => signal.removeEventListener('abort', stop));
    });
}

let crossed: Promise<Picture> | null = null;
/** The sign on what is not heard, as an image: the page's own picture of it. */
function notHeardSign(): Promise<Picture> {
    crossed ??= (async () => {
        const image = new Image();
        image.src = drawingAsImage('notHeard');
        await image.decode();
        return { image, width: image.naturalWidth, height: image.naturalHeight };
    })();
    return crossed;
}

/**
 * A canvas of the video's size, and what paints a beat of the piece on it. Every picture the video shows is there before
 * the first is painted: one that could not be fetched would be left out of every frame without a word.
 */
export async function painterOf(arr: Arrangement, hear: Hear, signal: AbortSignal): Promise<{ readonly canvas: HTMLCanvasElement; readonly paint: (beat: number) => void }> {
    const cards = cardsOfFilm(arr, hear);
    const [notHeard] = await unlessStopped(signal, Promise.all([fetched(notHeardSign()), fetched(loadLanePictures(cards))]));
    if (!notHeard || cards.some((id) => !cardPicture(id)) || (['rhythm', 'notation', 'pitch'] as const).some((lane) => !lanePicture(lane))) throw new NotMade(NO_PICTURES);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE.w;
    canvas.height = SIZE.h;
    const ctx = canvas.getContext('2d', { alpha: false })!;
    return { canvas, paint: (beat) => drawFilm(ctx, arr, hear, beat, { ...LOOK, notHeard }) };
}

/** What a video is told while it is made: when to stop, and where it says how much of it is done, from 0 to 1. */
export interface Making {
    readonly signal: AbortSignal;
    readonly onProgress: (done: number) => void;
}

/**
 * A video of a piece, with what is chosen to be heard in it: the whole band, one part by itself, or the band without one
 * part's sound (film.ts says what each shows). `mixer` is the piece's sound, which Play has too, so what is heard in the
 * video is what the page plays. It is as long whatever is heard, to the end of the piece's last sound.
 *
 * NotMade where it cannot be made, and FastRenderCancelled where it was stopped: it ends in no other way, so whoever asked
 * is always told something.
 */
export async function makeVideo(arr: Arrangement, hear: Hear, mixer: ReturnType<typeof mixerOf>, making: Making): Promise<{ readonly file: Blob; readonly kind: VideoFileKind }> {
    try {
        return await videoOf(arr, hear, mixer, making);
    } catch (e) {
        if (e instanceof NotMade) throw e;
        if (e instanceof FastRenderCancelled || making.signal.aborted) throw new FastRenderCancelled();
        console.warn('[ensemble] a video could not be made:', e);
        throw new NotMade(FAILED);
    }
}

async function videoOf(arr: Arrangement, hear: Hear, mixer: ReturnType<typeof mixerOf>, { signal, onProgress }: Making): Promise<{ readonly file: Blob; readonly kind: VideoFileKind }> {
    const as = await unlessStopped(signal, formatHere());
    if (!as) throw new NotMade(NO_WAY);
    // The renderer fetches what writes the file when it first makes one. It is fetched here before it, so that a connection
    // that has gone is told for what it is.
    if (!await unlessStopped(signal, fetched(import('mediabunny')))) throw new NotMade(NO_MAKER);
    const { canvas, paint } = await painterOf(arr, hear, signal);

    const { samples, seconds } = mixer.mix(hear);
    const audioBuffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: SAMPLE_RATE });
    audioBuffer.getChannelData(0).set(clamp(samples));

    let painted: number | null = null;
    try {
        // The renderer looks for a stop between one thing and the next, and waits for what the browser is in the middle of: a
        // whole sound to be written, say, which a slow one may take seconds for. Whoever stopped it does not wait with it. It
        // ends by itself, at its next look.
        const file = await unlessStopped(signal, renderFast({
            size: SIZE, format: as, fps: FILM.fps, durationSec: seconds, bitrate: BITRATE[as.kind], canvas, audioBuffer, onProgress, signal,
            hidden: () => document.hidden,
            // The picture changes with the beat, and with nothing else: between beats it is the one that is there.
            drawFrame: (at) => {
                const beat = beatOfFrame(arr, Math.round(at * FILM.fps), FILM.fps);
                if (beat !== painted) paint(beat);
                painted = beat;
            },
        }));
        return { file, kind: as.kind };
    } catch (e) {
        if (e instanceof FastRenderCancelled) throw e;
        console.warn('[ensemble] a video stopped part of the way through:', e);
        throw new NotMade(STOPPED);
    }
}
