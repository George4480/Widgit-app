// The alignment check, off the page's thread.
//
// src/audio/align.ts takes a second or two over a whole song, and a page that does that itself stops
// answering for as long. Here the two recordings are handed to a Worker, which answers with the result.
//
// Each recording is mixed to one channel on the page before it goes. That halves what is handed over, and
// what is handed over is a copy the Worker takes for its own (transferred, not copied a second time), so
// the recording the page plays from stays whole. A three-minute song at 48 kHz is 35 MB a track that way.
//
// One Worker serves one check and is then let go: a check is made when a song changes, not all the time,
// and a Worker kept waiting would keep the last songs' samples with it.
//
// The Worker is handed in (start), so the unit tests can stand in for one and run without a browser.

import { checkAlignment, downmix, type AlignmentCheck, type Pcm } from '../audio/align';
import { correctedLength, correctedTrack, type Correction } from '../audio/align-apply';

/** What the page sends the Worker, and what comes back: the check, or why it could not be made. */
export interface AlignRequest { id: number; full: Pcm; backing: Pcm }
export type AlignReply = { id: number; check: AlignmentCheck } | { id: number; error: string };

/** What the Worker does with one request. It never throws: a failure is an answer too. */
export function answer(request: AlignRequest): AlignReply {
    try {
        return { id: request.id, check: checkAlignment(request.full, request.backing) };
    } catch (error) {
        return { id: request.id, error: error instanceof Error ? error.message : String(error) };
    }
}

/** The part of a Worker this needs. */
export interface AlignWorker {
    postMessage(message: AlignRequest, transfer: Transferable[]): void;
    addEventListener(type: 'message', listener: (event: { data: AlignReply }) => void): void;
    addEventListener(type: 'error', listener: (event: { message?: string }) => void): void;
    terminate(): void;
}

/** A decoded recording, as an AudioBuffer gives it. */
export interface Recording {
    sampleRate: number;
    numberOfChannels: number;
    getChannelData(channel: number): Float32Array;
}

/** A recording as the check takes it: one channel, a copy, so handing it to the Worker takes nothing from the recording. */
export function pcmOf(recording: Recording): Pcm {
    const channels = Array.from({ length: recording.numberOfChannels }, (_, c) => recording.getChannelData(c));
    return { sampleRate: recording.sampleRate, channels: [downmix(channels)] };
}

/** A check under way: its result, and a way to give it up. */
export interface Alignment {
    result: Promise<AlignmentCheck>;
    /** Stops the Worker. The result is then refused with an error named AbortError. */
    cancel(): void;
}

let requests = 0;

const startWorker = (): AlignWorker => new Worker(new URL('./align-worker.ts', import.meta.url), { type: 'module' });

/**
 * Checks a backing track against a full track in a Worker. The two are handed over for good: their samples
 * are the Worker's from here on, and these arrays are left empty, so give it copies (`pcmOf` makes one).
 */
export function alignInWorker(full: Pcm, backing: Pcm, start: () => AlignWorker = startWorker): Alignment {
    const id = ++requests;
    let cancel = (): void => {};
    const result = new Promise<AlignmentCheck>((resolve, reject) => {
        let worker: AlignWorker | null = start();
        /** Lets the Worker go and settles once: whatever comes after is ignored. */
        const end = (settle: () => void): void => {
            if (!worker) return;
            worker.terminate();
            worker = null;
            settle();
        };
        worker.addEventListener('message', (event) => {
            const reply = event.data;
            if (reply.id !== id) return;
            end(() => ('check' in reply ? resolve(reply.check) : reject(new Error(reply.error))));
        });
        worker.addEventListener('error', (event) => end(() => reject(new Error(event.message || 'The alignment check could not be started.'))));
        cancel = () => end(() => reject(Object.assign(new Error('The alignment check was stopped.'), { name: 'AbortError' })));
        const buffers = [...Array.from(full.channels), ...Array.from(backing.channels)].map((channel) => channel.buffer);
        worker.postMessage({ id, full, backing }, [...new Set(buffers)]);
    });
    return { result, cancel: () => cancel() };
}

/** A recording that can be written to: what a browser's AudioBuffer is. */
export interface WritableRecording extends Recording {
    length: number;
    copyToChannel(source: Float32Array, channel: number, start?: number): void;
}

/** Seconds of sound worked out between two rests, so a three-minute track never holds the page up. */
const CORRECT_SECONDS = 4;

/**
 * The backing track moved to where the full track is (src/audio/align-apply.ts), as a new recording: every channel,
 * at the recording's own rate. It is made a few seconds at a time, resting between, so the page goes on drawing.
 * `make` gives the recording to write into (a browser's `createBuffer`); the one given is not changed.
 */
export async function correctRecording<T extends WritableRecording>(
    recording: Recording & { length: number },
    correction: Correction,
    make: (channels: number, length: number, sampleRate: number) => T,
    rest: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve)),
): Promise<T> {
    const rate = recording.sampleRate;
    const channels = Array.from({ length: recording.numberOfChannels }, (_, ch) => recording.getChannelData(ch));
    const length = correctedLength(recording.length, rate, correction);
    // A recording has at least one sample: a correction that leaves nothing of the track leaves one sample of silence.
    const out = make(recording.numberOfChannels, Math.max(1, length), rate);
    const block = Math.round(CORRECT_SECONDS * rate);
    for (let from = 0; from < length; from += block) {
        if (from > 0) await rest();
        correctedTrack(channels, rate, correction, from, Math.min(block, length - from)).forEach((data, ch) => out.copyToChannel(data, ch, from));
    }
    return out;
}
