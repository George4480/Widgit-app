// Starting a MediaRecorder on an export's stream. This is how the real-time export makes a video: in browsers without
// the frame-by-frame encoder, on machines where that encoder is slower than the song, and always for the progressive
// practice video (index.tsx: renderJobRealtime and renderProgressiveVideo).
//
// Which format to ask for. MP4 first, with H.264 pictures and, for a stream with sound, AAC sound: the kind of file the
// most players take, as the frame-by-frame export makes wherever it can (src/render.ts, pickExportFormat). Chrome and
// Edge record it where they have an AAC encoder, as on Windows and macOS; Chromium on Linux does not offer it, and
// records the WebM it always did. A browser offering MP4 only with other sound (Chromium on Linux offers H.264 with
// Opus) is not asked for that: few players outside a browser play Opus in an MP4. MediaRecorder.isTypeSupported says
// which formats a browser records in, but a yes there is not the whole answer:
//   - A list of codecs must name one for every kind of track the stream carries. Firefox accepts
//     "video/webm;codecs=vp8", then at start() refuses to record a sound track under it ("An audio track cannot be
//     recorded: video/webm;codecs=vp8 indicates an unsupported codec"; CI, 18 December 2026). So a stream with sound
//     asks for "vp9,opus" and "vp8,opus". Chromium records Opus sound in WebM either way, so its files do not change.
//   - A browser may offer none of the listed formats and still record in its own. When the browser offered none, the
//     app used to ask for "video/webm" anyway, which such a browser would refuse. Now the last try names no format.
//     No such browser has been seen: this is a safeguard, not a reported failure.
//   - A browser may have no MediaRecorder at all. Playwright's WebKit on Linux has none (CI, 18 December 2026). Then
//     nothing here can help: the caller decides what to do instead.
// Each format is tried until one starts. The constructor and start() can each refuse, and either refusal moves on
// to the next format. A recorder that did not start is dropped.
//
// The sound must run too. A recording is timed by its AudioContext's clock, so a context that stays suspended leaves
// it waiting for good. Firefox on CI kept the export's context suspended, its clock at 0 (18 December 2026), and a
// browser that lets sound start only on a click can do the same. soundRuns asks the context to run and says whether it
// does, so the caller can stop rather than wait (KD65).
//
// It reaches for no global but the timer: the browser's MediaRecorder and AudioContext are handed in, so the unit
// tests can stand in for any browser.

/** What this module needs of a MediaRecorder. */
export interface RecorderLike {
    start(): void;
}

/** The browser's MediaRecorder, as this module uses it. */
export interface RecorderApi<R extends RecorderLike> {
    isTypeSupported(format: string): boolean;
    create(stream: MediaStream, options: MediaRecorderOptions): R;
}

/** The format to try last: none named, so the browser records in its own. */
export const OWN_FORMAT = '';

/** MP4 with H.264 pictures and AAC sound: the format the real-time export asks for first, for a stream with sound. */
export const MP4_WITH_AAC = 'video/mp4;codecs=avc1,mp4a.40.2';
/** MP4 with H.264 pictures, for a stream without sound. */
export const MP4_SILENT = 'video/mp4;codecs=avc1';

/** The formats to ask for, best first, ending with the browser's own. */
export function recorderFormats(withSound: boolean): string[] {
    const codecs = withSound ? ['vp9,opus', 'vp8,opus'] : ['vp9', 'vp8'];
    return [withSound ? MP4_WITH_AAC : MP4_SILENT, ...codecs.map((c) => `video/webm;codecs=${c}`), 'video/webm', 'video/mp4', OWN_FORMAT];
}

/** What the person is told when no recorder will start. */
export const NO_RECORDER = 'Recording not supported or codec missing.';
/** What the person is told when the sound will not start. */
export const NO_SOUND = 'The sound would not start, so the video could not be recorded as it plays.';

/**
 * This browser cannot record the video as it plays: no format would start, or the sound would not. `refused` says
 * what the browser said, format by format, or why the sound did not start. The message is the person's.
 */
export class RecorderUnavailable extends Error {
    readonly refused: string[];
    constructor(refused: string[], message: string = NO_RECORDER) {
        super(message);
        this.name = 'RecorderUnavailable';
        this.refused = refused;
    }
}

/** What soundRuns needs of an AudioContext. */
export interface SoundClock {
    readonly state: string;
    resume(): Promise<void>;
}

/**
 * Whether the context's clock runs, asking it to run when it does not. Waits up to `waitMs` for it to start. A
 * resume() that never settles, or that is refused, counts as not running.
 */
export async function soundRuns(ctx: SoundClock, waitMs = 2000): Promise<boolean> {
    if (ctx.state === 'running') return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); }),
    ]);
    clearTimeout(timer);
    return ctx.state === 'running';
}

const nameOf = (format: string) => format || 'its own format';
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Make a recorder for the stream and start it, in the first format the browser will record it in. Returns the
 * recorder, already started, and the format asked for (OWN_FORMAT when none was named). Throws RecorderUnavailable when
 * no format starts.
 */
export function startRecorder<R extends RecorderLike>(stream: MediaStream, opts: {
    withSound: boolean;
    /** The video bitrate to ask for in this format. */
    bitrateFor(format: string): number;
    api: RecorderApi<R>;
}): { recorder: R; format: string } {
    const refused: string[] = [];
    for (const format of recorderFormats(opts.withSound)) {
        try {
            if (format !== OWN_FORMAT && !opts.api.isTypeSupported(format)) {
                refused.push(`${nameOf(format)}: not offered`);
                continue;
            }
            const videoBitsPerSecond = opts.bitrateFor(format);
            const recorder = opts.api.create(stream, format === OWN_FORMAT ? { videoBitsPerSecond } : { mimeType: format, videoBitsPerSecond });
            recorder.start();
            return { recorder, format };
        } catch (e) {
            refused.push(`${nameOf(format)}: ${reasonOf(e)}`);
        }
    }
    throw new RecorderUnavailable(refused);
}
