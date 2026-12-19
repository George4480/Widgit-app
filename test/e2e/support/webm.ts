// A small WebM (Matroska) reader for the export tests: tracks, the duration field
// and every block's track, time and keyframe flag.
//
// MediaRecorder can write the Segment and each Cluster with an unknown size. The
// build pinned here writes known sizes, but a Duration that ends at the last
// block's time, which leaves out the last frame's own length. So a file's real
// length comes from its blocks, and master elements are read as transparent
// (their children follow straight on), which works for known and unknown sizes
// alike; everything else is read or skipped by its size. A BlockGroup is read
// whole: MediaRecorder puts each video frame in one (with its alpha plane as a
// BlockAddition), and a Block is a keyframe when its group has no ReferenceBlock.

export interface WebmTrack {
    number: number;
    type: 'video' | 'audio' | 'other';
    codec: string;
    width?: number;
    height?: number;
    sampleRate?: number;
    channels?: number;
    /** Opus pre-skip, in nanoseconds (CodecDelay). */
    codecDelayNs?: number;
    /** The Video Colour element's codes (ISO/IEC 23091-4), when the file has one. */
    colour?: { matrix?: number; range?: number; transfer?: number; primaries?: number };
}

export interface WebmBlock {
    track: number;
    /** Block time in seconds. */
    time: number;
    keyframe: boolean;
    data: Buffer;
}

export interface WebmFile {
    /** The Info Duration, in seconds, when the file has one. */
    duration: number | null;
    tracks: WebmTrack[];
    blocks: WebmBlock[];
}

const ID = {
    EBML: 0x1a45dfa3, Segment: 0x18538067, SeekHead: 0x114d9b74, Info: 0x1549a966,
    TimecodeScale: 0x2ad7b1, Duration: 0x4489, MuxingApp: 0x4d80, Tracks: 0x1654ae6b, TrackEntry: 0xae,
    TrackNumber: 0xd7, TrackType: 0x83, CodecID: 0x86, CodecDelay: 0x56aa,
    Video: 0xe0, PixelWidth: 0xb0, PixelHeight: 0xba, Audio: 0xe1,
    SamplingFrequency: 0xb5, Channels: 0x9f, Cluster: 0x1f43b675, Timecode: 0xe7,
    SimpleBlock: 0xa3, BlockGroup: 0xa0, Block: 0xa1, ReferenceBlock: 0xfb,
    Colour: 0x55b0, MatrixCoefficients: 0x55b1, Range: 0x55b9, TransferCharacteristics: 0x55ba, Primaries: 0x55bb,
};
/** Masters whose children are read in place. */
const TRANSPARENT = new Set([
    ID.Segment, ID.Info, ID.Tracks, ID.TrackEntry, ID.Video, ID.Colour, ID.Audio, ID.Cluster,
]);

function readId(buf: Buffer, at: number): [number, number] {
    const first = buf[at];
    let len = 1;
    while (len <= 4 && !(first & (0x80 >> (len - 1)))) len++;
    if (len > 4) throw new Error(`bad element ID at ${at}`);
    let id = 0;
    for (let i = 0; i < len; i++) id = id * 256 + buf[at + i];
    return [id, len];
}

/** A size VINT; null for "unknown" (all value bits set). */
function readSize(buf: Buffer, at: number): [number | null, number] {
    const first = buf[at];
    let len = 1;
    while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
    if (len > 8) throw new Error(`bad size at ${at}`);
    let value = first & (0xff >> len);
    let allOnes = value === (0xff >> len);
    for (let i = 1; i < len; i++) {
        value = value * 256 + buf[at + i];
        if (buf[at + i] !== 0xff) allOnes = false;
    }
    return [allOnes ? null : value, len];
}

const uint = (b: Buffer) => b.reduce((v, x) => v * 256 + x, 0);
const float = (b: Buffer) => (b.length === 4 ? b.readFloatBE(0) : b.readDoubleBE(0));

/** A SimpleBlock's or Block's track, time and data; `key` decides the keyframe flag. */
function readBlock(body: Buffer, clusterTicks: number, key: (simpleKeyFlag: boolean) => boolean) {
    const [trackNo, tLen] = readSize(body, 0);
    const rel = body.readInt16BE(tLen);
    const flags = body[tLen + 2];
    if (flags & 0x06) throw new Error('laced blocks are not supported');
    return { track: trackNo!, ticks: clusterTicks + rel, keyframe: key(!!(flags & 0x80)), data: body.subarray(tLen + 3) };
}

export function parseWebm(buf: Buffer): WebmFile {
    let scaleNs = 1_000_000;
    let durationTicks: number | null = null;
    let clusterTicks = 0;
    const tracks: WebmTrack[] = [];
    const raw: { track: number; ticks: number; keyframe: boolean; data: Buffer }[] = [];
    let track: WebmTrack | null = null;

    let at = 0;
    while (at < buf.length) {
        const [id, idLen] = readId(buf, at);
        const [size, sizeLen] = readSize(buf, at + idLen);
        const start = at + idLen + sizeLen;
        if (TRANSPARENT.has(id)) {
            if (id === ID.TrackEntry) {
                track = { number: 0, type: 'other', codec: '' };
                tracks.push(track);
            }
            if (id === ID.Colour) track!.colour = {};
            at = start;
            continue;
        }
        if (size === null) throw new Error(`unknown size for element 0x${id.toString(16)} at ${at}`);
        const body = buf.subarray(start, start + size);
        switch (id) {
            case ID.TimecodeScale: scaleNs = uint(body); break;
            case ID.Duration: durationTicks = float(body); break;
            case ID.TrackNumber: track!.number = uint(body); break;
            case ID.TrackType: track!.type = uint(body) === 1 ? 'video' : uint(body) === 2 ? 'audio' : 'other'; break;
            case ID.CodecID: track!.codec = body.toString('latin1').replace(/\0+$/, ''); break;
            case ID.CodecDelay: track!.codecDelayNs = uint(body); break;
            case ID.PixelWidth: track!.width = uint(body); break;
            case ID.PixelHeight: track!.height = uint(body); break;
            case ID.SamplingFrequency: track!.sampleRate = float(body); break;
            case ID.Channels: track!.channels = uint(body); break;
            case ID.MatrixCoefficients: track!.colour!.matrix = uint(body); break;
            case ID.Range: track!.colour!.range = uint(body); break;
            case ID.TransferCharacteristics: track!.colour!.transfer = uint(body); break;
            case ID.Primaries: track!.colour!.primaries = uint(body); break;
            case ID.Timecode: clusterTicks = uint(body); break;
            case ID.SimpleBlock:
                raw.push(readBlock(body, clusterTicks, (k) => k));
                break;
            case ID.BlockGroup: {
                let block: Buffer | null = null;
                let referenced = false;
                for (let g = 0; g < body.length;) {
                    const [gid, gidLen] = readId(body, g);
                    const [gsize, gsizeLen] = readSize(body, g + gidLen);
                    if (gsize === null) throw new Error(`unknown size inside a BlockGroup at ${start + g}`);
                    const gstart = g + gidLen + gsizeLen;
                    if (gid === ID.Block) block = body.subarray(gstart, gstart + gsize);
                    if (gid === ID.ReferenceBlock) referenced = true;
                    g = gstart + gsize;
                }
                if (block) raw.push(readBlock(block, clusterTicks, () => !referenced));
                break;
            }
            default: break; // EBML header, SeekHead, Cues, Tags, Void, CRC and the rest
        }
        at = start + size;
    }
    const seconds = (ticks: number) => (ticks * scaleNs) / 1e9;
    return {
        duration: durationTicks === null ? null : seconds(durationTicks),
        tracks,
        blocks: raw.map((b) => ({ track: b.track, time: seconds(b.ticks), keyframe: b.keyframe, data: b.data })),
    };
}

/**
 * The muxer a WebM names in its Info (MuxingApp), or null when it names none or is not a WebM; a damaged one throws,
 * as parseWebm does. The elements are read as parseWebm reads them, not searched for the element's ID: the Info's
 * DateUTC, the time the file was made, stands just before it, and in whole milliseconds its last two bytes are that
 * ID's (4D 80) one millisecond in 1024. A file made then was read as naming no muxer (a full browser run,
 * 19 December 2026).
 */
export function webmMuxingApp(buf: Buffer): string | null {
    if (buf.length < 4 || buf.readUInt32BE(0) !== ID.EBML) return null;
    for (let at = 0; at < buf.length;) {
        const [id, idLen] = readId(buf, at);
        const [size, sizeLen] = readSize(buf, at + idLen);
        const start = at + idLen + sizeLen;
        if (TRANSPARENT.has(id)) { at = start; continue; }
        if (size === null) throw new Error(`unknown size for element 0x${id.toString(16)} at ${at}`);
        if (id === ID.MuxingApp) return buf.subarray(start, start + size).toString('latin1');
        at = start + size;
    }
    return null;
}

/** Blocks of the first track of a type, in file order. */
export function trackBlocks(file: WebmFile, type: 'video' | 'audio'): WebmBlock[] {
    const t = file.tracks.find((x) => x.type === type);
    return t ? file.blocks.filter((b) => b.track === t.number) : [];
}
