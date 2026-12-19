// AAC sound for the MP4 that the frame-by-frame export makes (src/render.ts): encoded by the browser's own encoder,
// and each packet placed by its order.
//
// An AAC-LC packet always holds 1024 samples, and an encoder gives its packets in order. So the k-th packet starts
// 1024 × k samples into what the encoder made, and that is where this module places it, not where the encoder's stamp
// says. An encoder may stamp every packet it made from one block of sound with that block's start. Playwright's WebKit
// on Linux did (CI, 19 December 2026). mediabunny's AudioBufferSource, which made this sound before, hands the encoder
// up to five seconds in a block and writes the stamps it gets back, so WebKit's MP4 listed about 236 packets at one
// time and 130 at another: its sound's timeline was not valid. The smoke test of the time checked only the file's
// length and that it had sound.
//
// What an encoder makes starts before the sound it was given: its priming, which no browser reports and which differs
// between them. Here that is the lead. It is measured as mediabunny measured it, but in packet order: a click is
// encoded as the song will be, the packets are decoded by the browser's own decoder, and the lead is how many samples
// after its own place the click comes out. FFmpeg's encoder, the browser tests' stand-in (test/e2e/support/aac.ts),
// leads by 1024 samples. WebKit's on Linux led its song by 2624, counting a frame of silence it was given first (CI's
// file, decoded in order and matched against its source). The MP4's edit list skips the lead, so the song starts with
// the first picture. And an encoder may keep back the end of what it is given, as WebKit's did, so silence is given
// after the song, and the file keeps the packets that hold the song and no more: the sound ends with the pictures.
//
// Two of WebKit's faults are worked around as mediabunny's code works around them. Its encoder turns the first 1024
// samples it is given into silence (WebKit bug 328491, Safari 27 on macOS), so it is given a frame of silence first,
// in the sound's own format, and the lead counts it. And it has described its sound with the contents of an esds box
// rather than an AudioSpecificConfig (WebKit bug 302253, Safari 26 and 27 on macOS; fixed in WebKit in October 2026,
// which Safaris already installed may not have): the AudioSpecificConfig inside is read where there is one. Whatever
// the encoder gave, the file is described by the AudioSpecificConfig this module writes: AAC-LC at the sound's rate
// and channels, as asked. An encoder whose own description says something else (another kind of AAC, or packets of
// 960 samples) is not used, and the export makes a WebM instead. One whose description cannot be read is not refused
// for that: its packets are decoded as what was asked, and the click must come out where it should.
//
// The browser's encoder and decoder are handed in (AacCodec), so the unit tests can stand in for any browser.

import { isWebKit } from './browser';

/** AAC-LC, the MP4's sound. */
export const AAC_CODEC = 'mp4a.40.2';
/** Samples in every AAC-LC packet. */
export const AAC_FRAME = 1024;
/** Where the click is put, in samples of silence before it. More than any lead believed (MAX_LEAD). */
export const CLICK_AT = 4096;
/** The longest lead believed. Apple's encoder primes 2112 samples; WebKit's on Linux led by 2624. */
export const MAX_LEAD = 4096;
/** Below this, what came out loudest is not the click: the encoder or decoder lost it. */
export const MIN_CLICK = 0.25;
/**
 * Silence given to the encoder after the sound (webCodecsAac), so that an encoder that keeps back the end of what it
 * is given still gives every packet that holds the sound. WebKit's on Linux gave 367 packets for 375874 samples, a
 * packet for each whole frame, and its MP4's sound ended 38 ms before its pictures (CI, 19 December 2026). As long as
 * the longest lead believed, and a frame: even an encoder that gives a packet only for each whole frame it is given,
 * its lead all its own, then gives them all. The packets after the sound's end hold only this silence, and are left
 * out of the file (aacPacketsFor).
 */
export const AAC_TAIL = MAX_LEAD + AAC_FRAME;

/** One packet, in the order the encoder gave it. */
export interface AacPacket {
    data: Uint8Array;
    /** When the encoder said it starts, in microseconds: kept to report, never used to place the packet. */
    stamp: number;
}

/** What an encoder made of some sound: its packets in order, and the description it gave with the first, if any. */
export interface AacEncoded {
    packets: AacPacket[];
    description: Uint8Array | null;
}

/** One piece of a decoder's output, in order: when the decoder said it starts (microseconds), and its first channel. */
export interface DecodedPiece {
    timestamp: number;
    samples: Float32Array;
}

/** The browser's AAC encoder and decoder, as this module uses them. */
export interface AacCodec {
    /** Encode one plane of float samples per channel, all of one length, as AAC-LC at this rate and bitrate. */
    encode(planes: Float32Array[], sampleRate: number, bitrate: number, signal?: AbortSignal): Promise<AacEncoded>;
    /** Decode these packets, given them at their places in order (packet k at k × 1024 samples). */
    decode(packets: Uint8Array[], sampleRate: number, channels: number, description: Uint8Array): Promise<DecodedPiece[]>;
}

/** The sampling frequencies an AudioSpecificConfig names by index (ISO/IEC 14496-3, 1.6.3.4). */
const FREQUENCIES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/**
 * The AudioSpecificConfig (ISO/IEC 14496-3, 1.6.2.1) of AAC-LC at this sampling rate, in this many channels (one or
 * two), in packets of 1024 samples: what the MP4's sound is described by.
 */
export function aacLcConfig(sampleRate: number, channels: number): Uint8Array {
    const fields: [value: number, bits: number][] = [[2, 5]];
    const index = FREQUENCIES.indexOf(sampleRate);
    if (index >= 0) fields.push([index, 4]);
    else fields.push([15, 4], [sampleRate, 24]);
    // The channel configuration, then the GASpecificConfig: packets of 1024 samples, no core coder, no extension.
    fields.push([channels, 4], [0, 1], [0, 1], [0, 1]);
    const bits = fields.reduce((n, [, b]) => n + b, 0);
    const out = new Uint8Array(Math.ceil(bits / 8));
    let at = 0;
    for (const [value, width] of fields) {
        for (let b = width - 1; b >= 0; b--, at++) {
            if (Math.floor(value / 2 ** b) % 2) out[at >> 3] |= 0x80 >> (at & 7);
        }
    }
    return out;
}

/** What an AudioSpecificConfig says, as far as this module needs it. */
export interface AacConfig {
    /** 2 for AAC-LC. */
    objectType: number;
    sampleRate: number;
    /** The channel configuration: the number of channels, for one or two. */
    channels: number;
    /** Samples in each packet, for AAC-LC: 1024, or 960. Null for other kinds of AAC. */
    frameLength: number | null;
}

/** Read an AudioSpecificConfig, or null where it is too short or names a reserved sampling frequency. */
export function readAacConfig(bytes: Uint8Array): AacConfig | null {
    let at = 0;
    const read = (width: number): number | null => {
        if (at + width > bytes.length * 8) return null;
        let v = 0;
        for (let i = 0; i < width; i++, at++) v = v * 2 + ((bytes[at >> 3] >> (7 - (at & 7))) & 1);
        return v;
    };
    let objectType = read(5);
    if (objectType === 31) {
        const more = read(6);
        objectType = more === null ? null : 32 + more;
    }
    const index = read(4);
    if (objectType === null || index === null) return null;
    const sampleRate = index === 15 ? read(24) : FREQUENCIES[index] ?? null;
    const channels = read(4);
    if (sampleRate === null || channels === null) return null;
    let frameLength: number | null = null;
    if (objectType === 2) {
        const flag = read(1);
        if (flag === null) return null;
        frameLength = flag ? 960 : 1024;
    }
    return { objectType, sampleRate, channels, frameLength };
}

/** A descriptor (ISO/IEC 14496-1, 8.3.3): its tag, where its body starts, and where it ends. */
function descriptorAt(bytes: Uint8Array, at: number): { tag: number; body: number; end: number } | null {
    if (at >= bytes.length) return null;
    const tag = bytes[at];
    let size = 0;
    let p = at + 1;
    for (let i = 0; i < 4; i++, p++) {
        if (p >= bytes.length) return null;
        size = size * 128 + (bytes[p] & 0x7f);
        if (!(bytes[p] & 0x80)) { p++; break; }
    }
    const end = p + size;
    return end <= bytes.length ? { tag, body: p, end } : null;
}

/**
 * The AudioSpecificConfig in an encoder's description: the description itself, or, where it is an ES descriptor or
 * an esds box's contents (its version and flags, then an ES descriptor), as WebKit has given, the DecoderSpecificInfo
 * inside it (ISO/IEC 14496-1, 7.2.6.5 to 7.2.6.7). Null where an ES descriptor holds none. An AudioSpecificConfig
 * cannot start with the ES descriptor's tag, 3, or with a 0: its first five bits would name no kind of audio.
 */
export function audioSpecificConfigOf(description: Uint8Array): Uint8Array | null {
    const boxed = description.length > 4 && description[0] === 0 && description[1] === 0 && description[2] === 0
        && description[3] === 0 && description[4] === 0x03;
    const from = boxed ? 4 : 0;
    if (description[from] !== 0x03) return description;
    const es = descriptorAt(description, from);
    if (!es) return null;
    // ES_ID, then flags saying which optional fields follow.
    let p = es.body + 2;
    if (p >= es.end) return null;
    const flags = description[p++];
    if (flags & 0x80) p += 2;                                 // dependsOn_ES_ID
    if (flags & 0x40) p += 1 + (description[p] ?? 0);         // the URL, after its length
    if (flags & 0x20) p += 2;                                 // OCR_ES_Id
    const config = descriptorAt(description, p);
    if (!config || config.tag !== 0x04) return null;
    // The DecoderConfigDescriptor's 13 bytes of its own, then its DecoderSpecificInfo.
    const info = descriptorAt(description, config.body + 13);
    if (!info || info.tag !== 0x05 || info.end > config.end) return null;
    return description.slice(info.body, info.end);
}

/**
 * Whether an encoder's description leaves it making what was asked: AAC-LC, packets of 1024 samples, at this rate, in
 * this many channels. No only where it says something else. No description, or one that cannot be read as an
 * AudioSpecificConfig (object type 0, or an ES descriptor with none inside), says nothing, and is taken for yes: the
 * file is described by aacLcConfig either way, and measureLead decodes the packets as that before trusting them.
 */
export function describesAskedSound(description: Uint8Array | null, sampleRate: number, channels: number): boolean {
    if (!description || description.length === 0) return true;
    const asc = audioSpecificConfigOf(description);
    const config = asc ? readAacConfig(asc) : null;
    if (!config || config.objectType === 0) return true;
    return config.objectType === 2 && config.frameLength === AAC_FRAME
        && config.sampleRate === sampleRate && config.channels === channels;
}

/** Where the k-th packet starts in the video, in seconds: k × 1024 samples into what the encoder made, less its lead. */
export function aacPacketTime(k: number, lead: number, sampleRate: number): number {
    return (k * AAC_FRAME - lead) / sampleRate;
}

/**
 * How many packets hold this many samples of sound, from the first: each that starts before the sound's end, the
 * lead counted. The ones after them hold only the silence given after the sound (AAC_TAIL), and are left out.
 */
export function aacPacketsFor(samples: number, lead: number): number {
    return Math.ceil((samples + lead) / AAC_FRAME);
}

/**
 * Where the click came out of the decoder, in samples counted from the first packet's first, or null where the
 * output cannot be placed. Where the decoder gave back every sample of every packet, it is counted. Where it gave
 * fewer, it held some back at the start (a decoder may leave out an encoder's priming itself), and its output is
 * placed by the times it gave it, which are the packets' places in order: if they run on without a gap, to the end
 * of the last packet. Times that start at 0 would not say whether the start or the end was held back, so they place
 * nothing.
 */
export function clickPlace(pieces: DecodedPiece[], packets: number, sampleRate: number): number | null {
    let total = 0;
    let loudest = -Infinity;
    let at = -1;
    for (const piece of pieces) {
        for (let i = 0; i < piece.samples.length; i++) {
            if (piece.samples[i] > loudest) { loudest = piece.samples[i]; at = total + i; }
        }
        total += piece.samples.length;
    }
    if (at < 0 || loudest < MIN_CLICK) return null;
    const made = packets * AAC_FRAME;
    if (total === made) return at;
    if (total > made) return null;
    const sampleUs = 1e6 / sampleRate;
    for (let i = 1; i < pieces.length; i++) {
        const expected = pieces[i - 1].timestamp + pieces[i - 1].samples.length * sampleUs;
        if (Math.abs(pieces[i].timestamp - expected) > sampleUs + 1) return null;
    }
    const start = Math.round((pieces[0].timestamp * sampleRate) / 1e6);
    if (Math.abs(start + total - made) > 1) return null;
    return start + at;
}

/**
 * The lead of this codec's AAC: how many samples into what its encoder makes the sound it was given starts. Null
 * where it cannot be trusted: the encoder made something other than what was asked, the click did not come out, or
 * it came out further than any encoder is believed to lead (or before its own place).
 */
export async function measureLead(codec: AacCodec, sampleRate: number, channels: number, bitrate: number): Promise<number | null> {
    const click = new Float32Array(3 * CLICK_AT);
    click[CLICK_AT] = 1;
    const encoded = await codec.encode(Array.from({ length: channels }, () => click), sampleRate, bitrate);
    if (!encoded.packets.length || !describesAskedSound(encoded.description, sampleRate, channels)) return null;
    const pieces = await codec.decode(encoded.packets.map((p) => p.data), sampleRate, channels, aacLcConfig(sampleRate, channels));
    const place = clickPlace(pieces, encoded.packets.length, sampleRate);
    if (place === null) return null;
    const lead = place - CLICK_AT;
    return lead >= 0 && lead <= MAX_LEAD ? lead : null;
}

/** The AAC options WebCodecs takes, which TypeScript's own types leave out: raw packets, not ADTS frames. */
type AacEncoderConfig = AudioEncoderConfig & { aac?: { format: 'aac' | 'adts' } };

/** How much sound each AudioData given to the encoder holds. */
const SLICE = 8 * AAC_FRAME;

/** Thrown when the export is cancelled while its sound is encoded. */
export class AacCancelled extends Error {
    constructor() { super('Sound encoding cancelled'); this.name = 'AacCancelled'; }
}

const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));
/** A copy of the bytes an encoder gave, however it gave them. */
const bytesOf = (given: AllowSharedBufferSource): Uint8Array => (ArrayBuffer.isView(given)
    ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice()
    : new Uint8Array(given).slice());

/** The browser's own AAC encoder and decoder (WebCodecs). */
export const webCodecsAac: AacCodec = {
    async encode(planes, sampleRate, bitrate, signal) {
        const channels = planes.length;
        const length = planes[0]?.length ?? 0;
        const packets: AacPacket[] = [];
        let description: Uint8Array | null = null;
        let failure: Error | null = null;
        const encoder = new AudioEncoder({
            output: (chunk, meta) => {
                const data = new Uint8Array(chunk.byteLength);
                chunk.copyTo(data);
                packets.push({ data, stamp: chunk.timestamp });
                const given = meta?.decoderConfig?.description;
                if (given && !description) description = bytesOf(given);
            },
            error: (e) => { failure ??= asError(e); },
        });
        const give = (frames: number, from: number | null, timestampSamples: number) => {
            // Planar: each channel's samples in turn.
            const data = new Float32Array(frames * channels);
            if (from !== null) for (let c = 0; c < channels; c++) data.set(planes[c].subarray(from, from + frames), c * frames);
            const audio = new AudioData({
                format: 'f32-planar', sampleRate, numberOfFrames: frames, numberOfChannels: channels,
                timestamp: Math.round((timestampSamples / sampleRate) * 1e6), data,
            });
            try { encoder.encode(audio); } finally { audio.close(); }
        };
        try {
            const config: AacEncoderConfig = { codec: AAC_CODEC, sampleRate, numberOfChannels: channels, bitrate, aac: { format: 'aac' } };
            encoder.configure(config);
            // WebKit's frame of silence, just before the sound: the 1024 samples it silences (WebKit bug 328491).
            if (isWebKit()) give(AAC_FRAME, null, -AAC_FRAME);
            for (let from = 0; from < length; from += SLICE) {
                if (signal?.aborted) throw new AacCancelled();
                if (failure) throw failure;
                give(Math.min(SLICE, length - from), from, from);
                if (encoder.encodeQueueSize > 16) await new Promise((r) => setTimeout(r, 0));
            }
            // Silence after the sound, so that the packets holding its end come out (AAC_TAIL).
            if (signal?.aborted) throw new AacCancelled();
            give(AAC_TAIL, null, length);
            await encoder.flush();
        } finally {
            if (encoder.state !== 'closed') encoder.close();
        }
        if (failure) throw failure;
        return { packets, description };
    },

    async decode(packets, sampleRate, channels, description) {
        const pieces: DecodedPiece[] = [];
        let failure: Error | null = null;
        const decoder = new AudioDecoder({
            output: (audio) => {
                try {
                    const samples = new Float32Array(audio.numberOfFrames);
                    audio.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
                    pieces.push({ timestamp: audio.timestamp, samples });
                } finally {
                    audio.close();
                }
            },
            error: (e) => { failure ??= asError(e); },
        });
        try {
            decoder.configure({ codec: AAC_CODEC, sampleRate, numberOfChannels: channels, description });
            const frameUs = (AAC_FRAME / sampleRate) * 1e6;
            packets.forEach((data, k) => {
                decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(k * frameUs), duration: Math.round(frameUs), data }));
            });
            await decoder.flush();
        } finally {
            if (decoder.state !== 'closed') decoder.close();
        }
        if (failure) throw failure;
        return pieces;
    },
};
