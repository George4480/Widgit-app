// What the person is told when a video cannot be made, or stops partway (slice B3, criterion B3.5).
//
// A video export can fail in a handful of ways, each at its own place: the song cannot be read, a Reduced vocal is
// asked of two tracks that may not be mixed, the browser has no
// way to make the video, the encoder or the recorder stops partway, See Song is hidden while the video records (a
// recording stands still while its page is hidden), the videos cannot be packed into one ZIP file, or the browser
// does not take the finished file. Each place names its failure (ExportFailure), so the message comes from what
// failed, not from the browser's wording of it, which varies from browser to browser and says nothing a teacher can
// act on. A failure named nowhere is told as one the app did not foresee, with the browser's words for whoever helps.
//
// Every message says what happened and what to try, and, once the export has begun, that no video was saved. It is
// shown in See Song's own dialog, not the browser's pop-up (index.tsx, showExportMessage).
//
// The frame-by-frame encoder failing partway is not here: the export then records the video as it plays instead,
// more slowly, and says nothing, since the teacher still gets the video (index.tsx, renderJob). Only a failure with
// no way left is told.

import { REDUCED_REFUSALS, refusalWords, type ReducedRefusal } from '../audio/versions';
import { NO_SOUND, RecorderUnavailable } from './recorder';

/** The ways an export can fail that the person is told about. */
export type ExportFailureKind =
    /** The project has no song, and a video plays one. */
    | 'no-song'
    /** No stage is ticked for the practice videos. */
    | 'no-stage'
    /** The song has no length and no cue is timed: the video would be empty. */
    | 'nothing'
    /** The song's file could not be read. */
    | 'decode'
    /**
     * A Reduced vocal was asked for and the two tracks may not be mixed, or the project has none. Its `cause` is why:
     * a `ReducedRefusal`, or `not-made`.
     */
    | 'not-mixed'
    /** The sound would not start, so the video could not be recorded as it plays. */
    | 'no-sound'
    /** This browser has no way left to make the video. */
    | 'unsupported'
    /** The encoder or the recorder stopped partway, with no other way left. */
    | 'stopped'
    /** See Song was hidden while the video was recording. */
    | 'hidden'
    /** The videos were made but could not be packed into one ZIP file. */
    | 'storage'
    /** The video was made but the browser did not take the file. */
    | 'handover'
    /** Anything else. */
    | 'unknown';

/** A failure an export names where it happens. `cause` is what the browser threw, kept for the console. */
export class ExportFailure extends Error {
    readonly kind: ExportFailureKind;
    readonly cause: unknown;
    constructor(kind: ExportFailureKind, cause?: unknown) {
        super(cause instanceof Error ? `${kind}: ${cause.message}` : kind);
        this.name = 'ExportFailure';
        this.kind = kind;
        this.cause = cause;
    }
}

/** What the person is told: a title, what happened, and what to try. */
export interface ExportMessage {
    title: string;
    happened: string;
    tryThis: string;
}

/** What failed, from whatever an export threw. */
export function failureKind(e: unknown): ExportFailureKind {
    if (e instanceof ExportFailure) return e.kind;
    // The recorder module's own failure: no recorder would start, or the sound would not.
    if (e instanceof RecorderUnavailable) return e.message === NO_SOUND ? 'no-sound' : 'unsupported';
    return 'unknown';
}

/** The browser's own words for a failure, for one the app did not foresee. */
function detailOf(e: unknown): string {
    const inner = e instanceof ExportFailure ? e.cause : e;
    if (inner instanceof Error) return inner.message.trim();
    return inner === undefined || inner === null ? '' : String(inner).trim();
}

/** Which export failed, as far as its message needs to know. */
export interface ExportAsked {
    /** How many videos it makes: the practice videos are several, packed into one ZIP file. */
    videos?: number;
    /** The one continuous practice video, which can only be recorded as it plays. */
    continuous?: boolean;
}

/** What to tell the person about a failed export. */
export function exportMessage(e: unknown, asked: ExportAsked = {}): ExportMessage {
    const several = (asked.videos ?? 1) > 1;
    const theVideo = several ? 'the videos' : 'the video';
    // The continuous video has no other way to be made; the practice videos, one for each stage, do.
    const practiceInstead = 'Use Export practice videos instead, which makes one video for each stage';
    switch (failureKind(e)) {
        case 'no-song':
            return {
                title: 'There is no song for the video',
                happened: 'This project has no song, and a video plays one.',
                tryThis: 'Add the song on the Upload step, then make the video again.',
            };
        case 'no-stage':
            return {
                title: 'No stage is ticked',
                happened: 'No stage is ticked, so there is no video to make.',
                tryThis: 'Tick the stages to make videos of, then try again.',
            };
        case 'nothing':
            return {
                title: 'There is nothing to put in the video yet',
                happened: 'The song has no length and no cue is timed, so the video would be empty.',
                tryThis: 'Add the song, or time the cues on the Sync step, then make the video again.',
            };
        case 'decode':
            return {
                title: 'The song could not be read',
                happened: "The song's file could not be read, so no video was saved.",
                tryThis: 'Add the song again on the Upload step, then make the video again. If it still cannot be read, save it as an MP3 or WAV file first.',
            };
        case 'not-mixed': {
            const why = e instanceof ExportFailure ? e.cause : undefined;
            return {
                title: 'The Reduced vocal video cannot be made',
                happened: REDUCED_REFUSALS.includes(why as ReducedRefusal)
                    ? refusalWords(why as ReducedRefusal)
                    : 'No Reduced vocal has been made for this project.',
                tryThis: 'The Full video and the Backing video can still be made as they are.',
            };
        }
        case 'no-sound':
            return {
                title: 'The sound would not start',
                happened: `The browser would not start the sound, so ${theVideo} could not be recorded as it plays, and no video was saved.`,
                tryThis: asked.continuous
                    ? `${practiceInstead}, or check that the computer can play sound and try again.`
                    : 'Check that the computer can play sound, then try again. If it still will not start, make the video in Chrome or Edge.',
            };
        case 'unsupported':
            return asked.continuous
                ? {
                    title: 'This browser cannot record the video',
                    happened: 'The continuous video can only be recorded as it plays, and this browser cannot record a video, so no video was saved.',
                    tryThis: `${practiceInstead}, or make this video in Chrome or Edge.`,
                }
                : {
                    title: 'This browser cannot make the video',
                    happened: several
                        ? 'This browser can neither record the videos as they play nor make them frame by frame, so no video was saved.'
                        : 'This browser can neither record the video as it plays nor make it frame by frame, so no video was saved.',
                    tryThis: 'Make the video in Chrome or Edge on a computer.',
                };
        case 'stopped':
            return {
                title: 'The video stopped partway',
                happened: "The browser's video encoder stopped partway through, so no video was saved.",
                tryThis: 'Make the video again. Closing other tabs and programs first can help.',
            };
        case 'hidden':
            return {
                title: 'The video stopped when See Song was hidden',
                happened: `See Song was hidden while ${theVideo} recorded, and a hidden page stops drawing, so the recording was stopped and no video was saved.`,
                tryThis: 'Make the video again, and keep See Song in front until it finishes.',
            };
        case 'storage':
            return {
                title: 'The videos could not be put in one file',
                happened: 'The videos were made, but the browser could not pack them into one ZIP file, so none was saved. The computer may be short of space.',
                tryThis: 'Free some space and try again, or tick one stage at a time, so that each video is saved on its own.',
            };
        case 'handover':
            return {
                title: several ? 'The videos were not saved' : 'The video was not saved',
                happened: `${several ? 'The videos were' : 'The video was'} made, but the browser did not take the file, so it was not saved.`,
                tryThis: 'Make the video again. If it is still not saved, check that the browser lets this page download files.',
            };
        case 'unknown': {
            const detail = detailOf(e);
            return {
                title: 'The video could not be made',
                happened: `Something went wrong while making ${theVideo}${detail ? ` (the browser said: ${detail})` : ''}, so no video was saved.`,
                tryThis: 'Make the video again. If it fails again, save the project, reload See Song and try once more.',
            };
        }
    }
}
