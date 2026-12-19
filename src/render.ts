// Faster-than-real-time video rendering.
//
// The original export pipeline is real-time by construction: it drives the
// canvas from `requestAnimationFrame`, clocks itself off a live AudioContext,
// and hands a `captureStream` to MediaRecorder — an API that samples the canvas
// as it is painted. A three-minute song therefore takes three minutes, and a set
// of practice videos takes that again for every stage. Measured: a 72s timeline
// exported in 74.2s, and 720p and 1080p took exactly the same time, which is the
// giveaway — nothing was working hard, it was waiting on a clock.
//
// This module renders the same frames deterministically instead. Frame i is
// simply the picture at t = i/fps: draw it, hand it to a WebCodecs VideoEncoder,
// move on. Audio is rendered through an OfflineAudioContext and encoded
// separately, then both are muxed on one shared timeline.
//
// Two things fall out of that beyond speed, and they matter as much:
//   - The output no longer depends on what the browser was doing at the time.
//     Under the old pipeline, switching tabs throttled rAF while the audio clock
//     kept running, so the render "finished" on schedule having captured frozen
//     frames. There was no warning and no way to tell from the file.
//   - Audio and video share one timeline by construction, so they cannot drift.
//
// Speed is NOT guaranteed: software VP9 measured 2.85x real time at 720p but
// 0.81x — slower than the old path — at 1080p on a machine with no hardware
// encoder. So `calibrateEncoder` measures the actual machine before committing,
// and the caller falls back to the real-time path when this one would lose.
//
// The file is an MP4 wherever this browser can make one: H.264 pictures, and AAC
// sound when the video has sound. MP4 with H.264 and AAC is the kind of file the
// most players take, PowerPoint and iPads among them; a WebM (VP9 or VP8 pictures,
// Opus sound) is what this path made before, and still makes where the browser
// cannot encode H.264, or a video with sound where it cannot encode AAC.
// pickExportFormat decides, by asking the browser's encoders. The MP4's sound is
// placed packet by packet in the order the encoder made it, not by the times the
// encoder stamps on it, which one browser gets wrong (src/runtime/aac.ts).

import { AAC_CODEC, AAC_FRAME, AacCancelled, aacLcConfig, aacPacketsFor, aacPacketTime, measureLead, webCodecsAac, type AacEncoded } from './runtime/aac';
import { isWebKit } from './runtime/browser';
import { EncoderWatch, timerClock } from './runtime/encoder-watch';

export interface FastRenderSize { w: number; h: number }

export interface FastRenderOptions {
    size: FastRenderSize;
    /** The file to make and the codec of its pictures, from pickExportFormat. */
    format: ExportFormat;
    fps: number;
    durationSec: number;
    bitrate: number;
    /** Paint the shared canvas for song-time `t`. Must be synchronous. */
    drawFrame: (t: number) => void;
    /** The canvas `drawFrame` paints into — wrapped directly as each VideoFrame. */
    canvas: HTMLCanvasElement;
    /** Decoded track to lay under the video, or null for a silent render. */
    audioBuffer: AudioBuffer | null;
    onProgress: (frac: number) => void;
    signal: AbortSignal;
    /** Whether See Song is hidden: meanwhile an encoder making nothing is not counted as stopped (KD95). */
    hidden: () => boolean;
}

/** Thrown when the caller aborts; callers unwind quietly rather than alerting. */
export class FastRenderCancelled extends Error {
    constructor() { super('Render cancelled'); this.name = 'FastRenderCancelled'; }
}

/** The file a fast render makes. */
export type VideoFileKind = 'mp4' | 'webm';

/** The file to make, and the WebCodecs codec its pictures are encoded in. */
export interface ExportFormat {
    kind: VideoFileKind;
    video: string;
}

/** The sound a video carries, as its encoder takes it: the track's sample rate, and one or two channels. */
export interface SoundShape {
    sampleRate: number;
    channels: number;
}

/** The sound of a decoded track, as the fast path encodes it: at most two channels. */
export function soundShape(buffer: AudioBuffer): SoundShape {
    return { sampleRate: buffer.sampleRate, channels: Math.min(2, buffer.numberOfChannels) };
}

/** Where a WebM plays, and how to get an MP4 instead: the browsers whose AAC encoder makes MP4 with sound. */
const WEBM_PLAYS = 'WebM plays in Chrome, Edge, Firefox and VLC. For a player that needs MP4, make the video in Chrome or Edge on Windows or a Mac.';

/**
 * What the person is told once videos are saved, one kind for each file: the format, since a file's name may not show
 * it (Windows hides the ending unless asked), and for a WebM where it plays and how to get an MP4. More than one file
 * is a ZIP.
 */
export function savedVideoNote(kinds: readonly VideoFileKind[]): string {
    const webm = kinds.includes('webm');
    if (kinds.length === 1) {
        return webm
            ? `Saved as a WebM video, because this browser can't make this video as MP4. ${WEBM_PLAYS}`
            : 'Saved as an MP4 video: the format most video players open.';
    }
    if (!webm) return 'The ZIP holds MP4 videos: the format most video players open.';
    return kinds.includes('mp4')
        ? `The ZIP holds MP4 and WebM videos: this browser couldn't make every one as MP4. ${WEBM_PLAYS}`
        : `The ZIP holds WebM videos, because this browser can't make these videos as MP4. ${WEBM_PLAYS}`;
}

/**
 * H.264 for an MP4, best first: the High, Main and Constrained Baseline profiles, each at level 4.0, which takes
 * 1920×1080 at 30 frames a second and so every export size. An encoder may offer only some of them.
 */
export const AVC_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'] as const;
/**
 * H.264 for an MP4 made in WebKit: Constrained Baseline alone. Safari's encoder stalls in the High and Main profiles
 * once a few frames wait for it, and says nothing (src/runtime/browser.ts): the export would never end.
 */
export const WEBKIT_AVC_CODECS = ['avc1.42e028'] as const;
/**
 * VP9 first for a WebM: markedly better compression for symbols over flat backgrounds, which is most of what these
 * videos are.
 */
export const WEBM_CODECS = ['vp09.00.10.08', 'vp8'] as const;
const AUDIO_CODEC = 'opus';
/** The sound's bitrate, Opus or AAC. */
export const SOUND_BITRATE = 128000;

/** What choosing a file asks of the browser: whether its encoders take a configuration. */
export interface EncoderProbe {
    video(config: VideoEncoderConfig): Promise<boolean>;
    /** Whether AAC sound of this shape encodes. */
    aac(sound: SoundShape): Promise<boolean>;
    /** Whether the browser is WebKit, whose H.264 encoder is asked for Constrained Baseline alone (WEBKIT_AVC_CODECS). */
    webkit?: boolean;
}

/**
 * The browser's own encoders. AAC counts only where its lead can be measured (aacLead): where the browser encodes
 * AAC of this shape, decodes it again, and the click it was given comes out where an encoder's priming can put it.
 */
export const browserProbe: EncoderProbe = {
    async video(config) {
        try {
            return !!(await VideoEncoder.isConfigSupported(config)).supported;
        } catch {
            return false;
        }
    },
    async aac(sound) {
        return (await aacLead(sound)) !== null;
    },
    webkit: isWebKit(),
};

/** Each sound shape's AAC lead, measured once a page: the encoder does not change while the page is open. */
const aacLeads = new Map<string, Promise<number | null>>();

/**
 * How many samples into what this browser's AAC encoder makes the sound it was given starts (src/runtime/aac.ts), for
 * sound of this shape; null where the browser cannot make AAC whose sound can be placed: then the video is a WebM.
 */
export function aacLead(sound: SoundShape): Promise<number | null> {
    const key = `${sound.sampleRate}/${sound.channels}`;
    let lead = aacLeads.get(key);
    if (!lead) {
        lead = (async () => {
            if (typeof AudioEncoder === 'undefined' || typeof AudioDecoder === 'undefined') return null;
            try {
                const asked = { codec: AAC_CODEC, sampleRate: sound.sampleRate, numberOfChannels: sound.channels, bitrate: SOUND_BITRATE };
                if (!(await AudioEncoder.isConfigSupported(asked)).supported) return null;
                const measured = await measureLead(webCodecsAac, sound.sampleRate, sound.channels, SOUND_BITRATE);
                if (measured === null) console.warn('[render] this browser\'s AAC could not be placed: its MP4s would have no sound in time; making WebM');
                return measured;
            } catch (e) {
                console.warn('[render] this browser\'s AAC encoder failed its check; making WebM:', e);
                return null;
            }
        })();
        aacLeads.set(key, lead);
    }
    return lead;
}

/**
 * The file a fast render makes at this size: an MP4 where the browser encodes H.264 at this size and, for a video
 * with sound, AAC of this sound; a WebM where it encodes VP9 or VP8 instead; null where it encodes none of them.
 * `bitrateFor` gives the pictures' bitrate in each kind of file (H.264 needs more bits than VP9 for the same look).
 */
export async function pickExportFormat(
    size: FastRenderSize, sound: SoundShape | null, bitrateFor: (kind: VideoFileKind) => number,
    probe: EncoderProbe = browserProbe,
): Promise<ExportFormat | null> {
    const encodes = (codec: string, kind: VideoFileKind) =>
        probe.video({ codec, width: size.w, height: size.h, bitrate: bitrateFor(kind), framerate: 30 });
    if (!sound || await probe.aac(sound)) {
        for (const codec of probe.webkit ? WEBKIT_AVC_CODECS : AVC_CODECS) if (await encodes(codec, 'mp4')) return { kind: 'mp4', video: codec };
    }
    for (const codec of WEBM_CODECS) if (await encodes(codec, 'webm')) return { kind: 'webm', video: codec };
    return null;
}

/** The encoder settings for the pictures, as the render and its calibration use them. */
function videoEncoderConfig(codec: string, size: FastRenderSize, bitrate: number, framerate: number): VideoEncoderConfig {
    return {
        codec, width: size.w, height: size.h, bitrate, framerate,
        latencyMode: 'realtime',    // measured ~20% quicker than 'quality' at the same bitrate
        // An MP4 holds H.264 as length-prefixed units, with the stream's settings (avcC) stored once, apart from them.
        ...(codec.startsWith('avc1') ? { avc: { format: 'avc' as const } } : {}),
    };
}

/** Everything this path needs, present and willing. Cheap; safe to call often. */
export function hasWebCodecs(): boolean {
    return typeof VideoEncoder !== 'undefined'
        && typeof AudioEncoder !== 'undefined'
        && typeof VideoFrame !== 'undefined'
        && typeof AudioData !== 'undefined'
        && typeof OfflineAudioContext !== 'undefined';
}

/** First WebM video codec the machine will actually encode at this size, or null. */
export async function pickVideoCodec(size: FastRenderSize, bitrate: number): Promise<string | null> {
    if (!hasWebCodecs()) return null;
    for (const codec of WEBM_CODECS) {
        if (await browserProbe.video({ codec, width: size.w, height: size.h, bitrate, framerate: 30 })) return codec;
    }
    return null;
}

/**
 * Measure real throughput on THIS machine, in milliseconds per frame.
 *
 * There is no way to ask a browser whether its encoder is hardware-backed, so
 * this measures instead. Two details matter, both learned the hard way:
 *
 *  - It draws the REAL frames, sampled across the song, not a synthetic test
 *    pattern. A flat rectangle encodes far quicker than a screen of symbol tiles
 *    with shadows, and a synthetic probe predicted 1.91x real time at 1080p on a
 *    machine that then delivered 0.85x.
 *  - It throws away the first frames. Encoder start-up makes the opening burst
 *    unrepresentative in both directions, which is how a 1080p probe once came
 *    out FASTER than the same probe at 720p.
 *
 * Costs roughly a second, which a multi-minute render can well afford.
 */
export async function calibrateEncoder(opts: {
    size: FastRenderSize;
    codec: string;
    bitrate: number;
    canvas: HTMLCanvasElement;
    drawFrame: (t: number) => void;
    durationSec: number;
    frames?: number;
    warmup?: number;
    /** Cancel: the measuring stops at its next wait on the encoder, with FastRenderCancelled. */
    signal?: AbortSignal;
    /** Whether See Song is hidden: meanwhile an encoder making nothing is not counted as stopped (KD95). */
    hidden: () => boolean;
}): Promise<number> {
    const { size, codec, bitrate, canvas, drawFrame, durationSec } = opts;
    const frames = opts.frames ?? 24;
    const warmup = opts.warmup ?? 8;

    // An encoder that stops making frames fails the measuring (EncoderStalled), rather than holding it for good (KD95).
    const encoder = new VideoEncoder({ output: () => watch.made(), error: () => {} });
    const watch = new EncoderWatch(encoder, opts.signal, () => new FastRenderCancelled(), timerClock(opts.hidden));
    try {
        encoder.configure(videoEncoderConfig(codec, size, bitrate, 30));

        let t0 = 0;
        for (let i = 0; i < frames; i++) {
            // Spread the samples over the whole song so the measurement sees the
            // real range of content, not just the opening bar.
            drawFrame((i / frames) * durationSec);
            const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30) });
            encoder.encode(frame, { keyFrame: i === 0 });
            frame.close();
            if (encoder.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 0));
            if (i === warmup - 1) { await watch.flush(); t0 = performance.now(); }
        }
        await watch.flush();
        const measured = frames - warmup;
        return (performance.now() - t0) / Math.max(1, measured);
    } finally {
        if (encoder.state !== 'closed') encoder.close();
    }
}

/**
 * Render one video without a real-time clock anywhere, and return the muxed
 * file, MP4 or WebM as `format` says. Resolves only once every frame has been
 * encoded and the container is finalised, so the caller gets a complete file or
 * an exception.
 */
export async function renderFast(opts: FastRenderOptions): Promise<Blob> {
    const { size, format, fps, durationSec, bitrate, drawFrame, canvas, audioBuffer, onProgress, signal } = opts;
    const codec = format.video;
    const mp4 = format.kind === 'mp4';

    // mediabunny is only pulled down when a fast render actually happens, the
    // same treatment PDF.js/jsPDF/JSZip get — it never enters the initial load.
    const {
        Output,
        Mp4OutputFormat,
        WebMOutputFormat,
        BufferTarget,
        EncodedVideoPacketSource,
        EncodedAudioPacketSource,
        EncodedPacket,
    } = await import('mediabunny');

    // The track, padded or cut to the video's length. OfflineAudioContext renders far quicker than real time, so this is cheap.
    const track = audioBuffer ? await fitTrack(audioBuffer, durationSec) : null;
    // The sound is encoded here, before the pictures: a WebM's Opus as it always was, an MP4's AAC the same way. The
    // AAC packets are placed by their order, less the encoder's lead (src/runtime/aac.ts), measured when the file was
    // chosen, so the sound starts with the first picture.
    const opus = track && !mp4 ? await encodeOpus(track, signal) : null;
    const aac = track && mp4 ? await encodeAac(track, signal) : null;

    const target = new BufferTarget();
    const output = new Output({
        // Fast start: the file's index goes before its pictures and sound, so a player can start it, or jump about in
        // it, before reading it to the end.
        format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
        target,
    });
    const videoSource = new EncodedVideoPacketSource(mp4 ? 'avc' : codec.startsWith('vp09') ? 'vp9' : 'vp8');
    output.addVideoTrack(videoSource, { frameRate: fps });
    const opusSource = opus ? new EncodedAudioPacketSource('opus') : null;
    if (opusSource) output.addAudioTrack(opusSource);
    const aacSource = aac ? new EncodedAudioPacketSource('aac') : null;
    if (aacSource) output.addAudioTrack(aacSource);
    await output.start();

    let encodeError: Error | null = null;
    let firstVideoChunk = true;
    const videoAdds: Promise<void>[] = [];
    const encoder = new VideoEncoder({
        output: (chunk, meta) => {
            watch.made();
            const packet = EncodedPacket.fromEncodedChunk(chunk);
            const chunkMeta: EncodedVideoChunkMetadata | undefined = firstVideoChunk
                ? {
                    ...meta,
                    decoderConfig: {
                        codec,
                        codedWidth: size.w,
                        codedHeight: size.h,
                        ...meta?.decoderConfig,
                    },
                }
                : meta;
            firstVideoChunk = false;
            videoAdds.push(
                videoSource.add(packet, chunkMeta).catch((e) => {
                    encodeError ??= e instanceof Error ? e : new Error(String(e));
                }),
            );
        },
        error: (e) => { encodeError = e instanceof Error ? e : new Error(String(e)); },
    });
    // The waits on the encoder end at once on Cancel, and fail once it stops making frames (KD95).
    const watch = new EncoderWatch(encoder, signal, () => new FastRenderCancelled(), timerClock(opts.hidden));
    encoder.configure(videoEncoderConfig(codec, size, bitrate, fps));

    const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
    try {
        for (let i = 0; i < totalFrames; i++) {
            if (signal.aborted) throw new FastRenderCancelled();
            if (encodeError) throw encodeError;

            drawFrame(i / fps);
            const frame = new VideoFrame(canvas, {
                timestamp: Math.round((i * 1e6) / fps),
                duration: Math.round(1e6 / fps),
            });
            // A keyframe every 2s keeps seeking usable without inflating the file.
            encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
            frame.close();

            // Backpressure. Without this the encoder queue grows unbounded and a
            // long song exhausts memory before it finishes.
            if (encoder.encodeQueueSize > 8) {
                await watch.drain(4);
            } else if ((i & 15) === 0) {
                // Yield periodically anyway so the overlay repaints and Cancel is
                // clickable — this loop otherwise never lets go of the main thread.
                await new Promise(r => setTimeout(r, 0));
            }
            onProgress((i + 1) / totalFrames);
        }
        await watch.flush();
        await Promise.all(videoAdds);
        if (encodeError) throw encodeError;
        // Opus needs its decoder config (the OpusHead) carried into the container
        // or the track will not play; mediabunny reads it off the chunk metadata.
        if (opus && opusSource) {
            const firstAudioTs = opus.chunks[0]?.timestamp ?? 0;
            for (const c of opus.chunks) {
                const tsSec = Math.max(0, (c.timestamp - firstAudioTs) / 1e6);
                const durSec = Math.max(0, c.duration / 1e6);
                await opusSource.add(new EncodedPacket(c.data, c.type, tsSec, durSec), c.meta);
            }
        }
        if (aac && aacSource) {
            // Packet k starts k × 1024 samples into what the encoder made, less its lead: the first packets start
            // before 0, and the MP4's edit list skips them. The description is the one asked for (aacLcConfig). The
            // packets after the sound's end hold only the silence given after it, and are left out.
            const { sampleRate, channels, lead } = aac;
            const description = aacLcConfig(sampleRate, channels);
            const needed = aacPacketsFor(aac.samples, lead);
            if (aac.packets.length < needed) {
                console.warn(`[render] the AAC encoder gave ${aac.packets.length} packets of the ${needed} the sound needs: it ends early`);
            }
            for (let k = 0; k < Math.min(needed, aac.packets.length); k++) {
                if (signal.aborted) throw new FastRenderCancelled();
                await aacSource.add(
                    new EncodedPacket(aac.packets[k].data, 'key', aacPacketTime(k, lead, sampleRate), AAC_FRAME / sampleRate),
                    k === 0 ? { decoderConfig: { codec: AAC_CODEC, sampleRate, numberOfChannels: channels, description } } : undefined,
                );
            }
        }
        await output.finalize();
    } catch (e) {
        // Whatever stopped it, the file is not wanted: let the encoders go now rather than when the page is collected.
        if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
        throw e;
    } finally {
        if (encoder.state !== 'closed') encoder.close();
    }

    if (!target.buffer) throw new Error(`${mp4 ? 'MP4' : 'WebM'} muxer produced an empty buffer.`);
    return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
}

/**
 * The track rendered offline to the video's length: a song shorter than its tile
 * timeline ends in silence rather than a truncated file. At most two channels.
 */
async function fitTrack(buffer: AudioBuffer, durationSec: number): Promise<AudioBuffer> {
    const sampleRate = buffer.sampleRate;
    const { channels } = soundShape(buffer);
    const frames = Math.ceil(durationSec * sampleRate);
    const offline = new OfflineAudioContext(channels, frames, sampleRate);
    const src = offline.createBufferSource();
    src.buffer = buffer;
    src.connect(offline.destination);
    src.start(0);
    return offline.startRendering();
}

/**
 * AAC-encode the fitted track with the browser's encoder, its packets kept in order. With them, what places them: the
 * encoder's lead for sound of this shape, measured when the file was chosen (aacLead), the sound's shape, and its
 * length in samples, which says how many of the packets the file needs (aacPacketsFor).
 */
async function encodeAac(track: AudioBuffer, signal: AbortSignal): Promise<AacEncoded & { lead: number; sampleRate: number; channels: number; samples: number }> {
    const { sampleRate, channels } = soundShape(track);
    const lead = await aacLead({ sampleRate, channels });
    if (lead === null) throw new Error('This browser\'s AAC sound cannot be placed in the video.');
    const planes: Float32Array[] = [];
    for (let c = 0; c < channels; c++) planes.push(track.getChannelData(c));
    try {
        return { ...(await webCodecsAac.encode(planes, sampleRate, SOUND_BITRATE, signal)), lead, sampleRate, channels, samples: track.length };
    } catch (e) {
        if (e instanceof AacCancelled || signal.aborted) throw new FastRenderCancelled();
        throw e;
    }
}

/**
 * Opus-encode the fitted track. Returns raw chunks rather than feeding the
 * muxer directly so the caller can add them after the video track, which keeps
 * the muxer's cue points tidy.
 */
async function encodeOpus(rendered: AudioBuffer, signal: AbortSignal) {
    const sampleRate = rendered.sampleRate;
    const channels = rendered.numberOfChannels;

    const chunks: { data: Uint8Array; type: 'key' | 'delta'; timestamp: number; duration: number; meta?: EncodedAudioChunkMetadata }[] = [];
    let encodeError: Error | null = null;
    const encoder = new AudioEncoder({
        output: (chunk, meta) => {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            chunks.push({ data, type: chunk.type as 'key' | 'delta', timestamp: chunk.timestamp, duration: chunk.duration ?? 0, meta });
        },
        error: (e) => { encodeError = e instanceof Error ? e : new Error(String(e)); },
    });
    encoder.configure({ codec: AUDIO_CODEC, numberOfChannels: channels, sampleRate, bitrate: SOUND_BITRATE });

    // Feed it in ~20ms slices, interleaved as the encoder expects.
    const SLICE = Math.round(sampleRate * 0.02);
    const planar: Float32Array[] = [];
    for (let c = 0; c < channels; c++) planar.push(rendered.getChannelData(c));
    const scratch = new Float32Array(SLICE * channels);

    for (let off = 0; off < rendered.length; off += SLICE) {
        if (signal.aborted) { encoder.close(); throw new FastRenderCancelled(); }
        if (encodeError) { encoder.close(); throw encodeError; }
        const n = Math.min(SLICE, rendered.length - off);
        for (let i = 0; i < n; i++) {
            for (let c = 0; c < channels; c++) scratch[i * channels + c] = planar[c][off + i];
        }
        const data = new AudioData({
            format: 'f32',
            sampleRate,
            numberOfFrames: n,
            numberOfChannels: channels,
            timestamp: Math.round((off / sampleRate) * 1e6),
            data: scratch.subarray(0, n * channels),
        });
        encoder.encode(data);
        data.close();
        if (encoder.encodeQueueSize > 16) await new Promise(r => setTimeout(r, 0));
    }
    await encoder.flush();
    encoder.close();
    if (encodeError) throw encodeError;
    return { chunks, channels, sampleRate };
}
