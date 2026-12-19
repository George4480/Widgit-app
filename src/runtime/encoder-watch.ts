// An encoder that stops making frames (KD95).
//
// The frame-by-frame export gives its VideoEncoder a frame, and the encoder makes a piece of the video from it a little
// later, on a thread of its own. The export waits on the encoder in two places: while too many frames wait for it, and
// at the end, for it to finish. An encoder that stopped making anything kept the export in that wait for good, and
// Cancel did not end it: the wait looked at nothing else. Safari's H.264 encoder is reported to stop like this in the
// profiles the app no longer asks it for (docs/verification/export-devices.md).
//
// The export now waits through a watch. Cancel ends the wait at once. An encoder that makes nothing for
// ENCODER_STALL_MS of a wait is taken to have failed (EncoderStalled), as one that throws is, so the video is then
// recorded as it plays instead (index.tsx, renderJob).
//
// Only time See Song is running and shown counts towards ENCODER_STALL_MS. A hidden page's timers are held back, for a
// minute at a time in some browsers; a hidden page may be frozen; and a computer may sleep with See Song open. The time
// between two looks would otherwise count as time the encoder had and made nothing in, and a working encoder would be
// given up on: the video, and later ones of the session at that size, recorded as it plays instead. While See Song runs
// the watch looks every few milliseconds, so a gap longer than RESUME_GAP_MS between two looks is time it was not
// running, and is not counted.

/** How long an encoder may go on making nothing while the export waits on it before it is taken to have stopped. */
export const ENCODER_STALL_MS = 10_000;

/** A gap between two looks longer than this is time See Song was not running. */
export const RESUME_GAP_MS = 1_000;

/** The encoder holds the frames given it and has stopped making anything from them. */
export class EncoderStalled extends Error {
    constructor() {
        super('The video encoder stopped making frames.');
        this.name = 'EncoderStalled';
    }
}

/** What the watch reads of an encoder: how many frames wait for it, and its flush. */
export interface WatchedEncoder {
    readonly encodeQueueSize: number;
    flush(): Promise<void>;
}

/** The watch's clock, and what it waits with. Tests give their own. */
export interface WatchClock {
    now(): number;
    /** Let other work run for about `ms`. */
    pause(ms: number): Promise<void>;
    /** Whether the page is hidden: time then is not counted. */
    hidden(): boolean;
}

/**
 * The page's own timers. Whether See Song is hidden is given by the caller: the runtime layer does not read the page
 * (scripts/lib/layers.mjs).
 */
export function timerClock(hidden: () => boolean): WatchClock {
    return {
        now: () => performance.now(),
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
        hidden,
    };
}

export class EncoderWatch {
    /** How long the wait under way has gone with the encoder making nothing, counting only time See Song ran shown. */
    private waited = 0;
    /** When the watch last looked, or the wait began, or the encoder last made something. */
    private looked: number;

    /** `cancelled` gives what to throw once `signal` is aborted: each caller ends a cancelled export its own way. */
    constructor(
        private readonly encoder: WatchedEncoder,
        private readonly signal: AbortSignal | undefined,
        private readonly cancelled: () => Error,
        private readonly clock: WatchClock,
    ) {
        this.looked = clock.now();
    }

    /** The encoder made something: a slow encoder still making things is not taken to have stopped. */
    made(): void {
        this.restart();
    }

    /** Wait until no more than `most` frames wait for the encoder: ended by Cancel, or failed once the encoder stalls. */
    async drain(most: number): Promise<void> {
        this.restart();
        while (this.encoder.encodeQueueSize > most) {
            this.check();
            await this.clock.pause(0);
        }
    }

    /**
     * Wait for the encoder to finish: ended by Cancel, or failed once the encoder stalls, or as its flush fails. A flush
     * given up on is left to fail when the encoder is closed, with nothing listening for it then.
     */
    async flush(): Promise<void> {
        this.restart();
        let settled = false;
        let failure: { error: unknown } | null = null;
        this.encoder.flush().then(
            () => { settled = true; },
            (error: unknown) => { settled = true; failure = { error }; },
        );
        while (!settled) {
            this.check();
            await this.clock.pause(10);
        }
        if (failure) throw (failure as { error: unknown }).error;
    }

    /** Time from here is held against the encoder: drawing frames before a wait is not. */
    private restart(): void {
        this.waited = 0;
        this.looked = this.clock.now();
    }

    /** Between pauses of a wait: Cancel first, then the encoder having made nothing for ENCODER_STALL_MS of it. */
    private check(): void {
        if (this.signal?.aborted) throw this.cancelled();
        const now = this.clock.now();
        const gap = now - this.looked;
        this.looked = now;
        if (gap <= RESUME_GAP_MS && !this.clock.hidden()) this.waited += gap;
        if (this.waited > ENCODER_STALL_MS) throw new EncoderStalled();
    }
}
