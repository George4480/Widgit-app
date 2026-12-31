// What making a video of a piece and making a PDF of it have in common (make-video.ts, make-paper.ts). What is asked for
// comes whole or not at all: where it does not come it was stopped by whoever asked, or it is said why, in words for them.

import { FastRenderCancelled } from '../render';

/** What a file is told while it is made: when to stop, and where it says how much of it is done, from 0 to 1. */
export interface Making {
    readonly signal: AbortSignal;
    readonly onProgress: (done: number) => void;
}
/** What is made, as it is said. */
export type Made = 'video' | 'PDF';

/** That a file was not made, and why: its message is for the teacher who asked for it. */
export class NotMade extends Error {
    constructor(why: string) { super(why); this.name = 'NotMade'; }
}
export const failed = (what: Made): string => `The ${what} could not be made, so nothing was saved. Press Save, load this page again, and try once more.`;
export const noPictures = (what: Made): string => `A picture could not be fetched, so no ${what} was made. Check the connection and try again.`;

/** What a promise gives; or that the making was stopped, as soon as it is. What the promise comes to after that is nobody's. */
export function unlessStopped<T>(signal: AbortSignal, coming: Promise<T>): Promise<T> {
    return new Promise((give, fail) => {
        const stop = (): void => fail(new FastRenderCancelled());
        if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
        void coming.then(give, fail).finally(() => signal.removeEventListener('abort', stop));
    });
}

/**
 * Make a file: what `work` gives. It ends in no other way than with NotMade where it cannot be made, and with
 * FastRenderCancelled where it was stopped, so whoever asked is always told something.
 */
export async function make<T>(what: Made, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (e) {
        if (e instanceof NotMade) throw e;
        if (e instanceof FastRenderCancelled || signal.aborted) throw new FastRenderCancelled();
        console.warn(`[ensemble] a ${what} could not be made:`, e);
        throw new NotMade(failed(what));
    }
}
