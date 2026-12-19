// A small MP4 (ISO base media file) reader for the export tests: tracks, the
// movie's duration, each track's edit list, and every sample's track, time,
// length in time, keyframe flag and bytes. It reads the two kinds of file the app
// can make: frame by frame (src/render.ts), one moov holding every sample's place,
// put before the mdat (fast start); and a browser's recorder (Chrome and Edge,
// where they record MP4), which lists its samples in fragments (moof boxes) as it
// goes.
//
// It is read independently of the library that writes the file (mediabunny), so
// a mistake in one is not repeated, unseen, in the other.

export interface Mp4Track {
    id: number;
    type: 'video' | 'audio' | 'other';
    /** The sample entry's code: avc1, mp4a, Opus… */
    codec: string;
    /** Units of time per second in this track's sample times. */
    timescale: number;
    width?: number;
    height?: number;
    sampleRate?: number;
    channels?: number;
    /** The avcC box's body: the H.264 stream's settings, as a decoder takes them (its description). */
    avcC?: Buffer;
    /** The AAC AudioSpecificConfig from the esds box. */
    audioConfig?: Buffer;
    /**
     * The track's edit list, when it has one: the time left empty before the track starts (seconds of the movie), the
     * media time it starts from (seconds of the track: the part before it, such as an AAC encoder's first silence, is
     * not played), and how long it plays from there (seconds of the movie; 0 where the edit says nothing).
     */
    edit?: { emptySec: number; mediaStartSec: number; playsSec: number };
}

export interface Mp4Sample {
    track: number;
    /** Presentation time in seconds, as the track's own times say it (before any edit list). */
    time: number;
    /** Length in seconds. */
    duration: number;
    keyframe: boolean;
    data: Buffer;
}

export interface Mp4File {
    /** The movie header's duration, in seconds. */
    duration: number;
    /** Whether the moov comes before the media data, so a player can start before reading to the end. */
    fastStart: boolean;
    /** Whether the samples are listed in fragments (moof boxes) rather than in the moov: a recorder's file. */
    fragmented: boolean;
    /** The ftyp box's major brand and compatible brands. */
    brands: string[];
    tracks: Mp4Track[];
    samples: Mp4Sample[];
}

interface Box { type: string; start: number; body: number; end: number }

/** The boxes between start and end, at one level. */
function boxes(buf: Buffer, start: number, end: number): Box[] {
    const out: Box[] = [];
    for (let at = start; at + 8 <= end;) {
        let size = buf.readUInt32BE(at);
        let body = at + 8;
        if (size === 1) { size = Number(buf.readBigUInt64BE(at + 8)); body = at + 16; }
        if (size === 0) size = end - at;
        if (size < 8 || at + size > end) throw new Error(`MP4: box at ${at} runs past its parent`);
        out.push({ type: buf.toString('latin1', at + 4, at + 8), start: at, body, end: at + size });
        at += size;
    }
    return out;
}
const child = (buf: Buffer, parent: Box, type: string) => boxes(buf, parent.body, parent.end).find((b) => b.type === type);
const need = (box: Box | undefined, what: string): Box => {
    if (!box) throw new Error(`MP4: no ${what}`);
    return box;
};

/** An MPEG-4 descriptor's length: up to four bytes of seven bits each. */
function descriptorLength(buf: Buffer, at: number): [number, number] {
    let len = 0;
    for (let i = 0; i < 4; i++) {
        const b = buf[at + i];
        len = (len << 7) | (b & 0x7f);
        if (!(b & 0x80)) return [len, at + i + 1];
    }
    return [len, at + 4];
}

/** The DecoderSpecificInfo (tag 5) inside an esds box's ES_Descriptor (tag 3) and DecoderConfigDescriptor (tag 4). */
function esdsConfig(buf: Buffer, esds: Box): Buffer | undefined {
    let at = esds.body + 4;   // version and flags
    const end = esds.end;
    while (at < end) {
        const tag = buf[at];
        const [len, body] = descriptorLength(buf, at + 1);
        if (tag === 3) {
            // ES_ID, then flags: a stream it depends on, a URL, an OCR stream, each with its own fields.
            const flags = buf[body + 2];
            let p = body + 3;
            if (flags & 0x80) p += 2;
            if (flags & 0x40) p += 1 + buf[p];
            if (flags & 0x20) p += 2;
            at = p;
        } else if (tag === 4) {
            at = body + 13;
        } else if (tag === 5) {
            return buf.subarray(body, body + len);
        } else {
            at = body + len;
        }
    }
    return undefined;
}

export function parseMp4(buf: Buffer): Mp4File {
    const top = boxes(buf, 0, buf.length);
    const ftyp = need(top.find((b) => b.type === 'ftyp'), 'ftyp box');
    const brands = [buf.toString('latin1', ftyp.body, ftyp.body + 4)];
    for (let at = ftyp.body + 8; at + 4 <= ftyp.end; at += 4) brands.push(buf.toString('latin1', at, at + 4));
    const moov = need(top.find((b) => b.type === 'moov'), 'moov box');
    const firstMdat = top.findIndex((b) => b.type === 'mdat');
    const fastStart = firstMdat === -1 || top.indexOf(moov) < firstMdat;

    const mvhd = need(child(buf, moov, 'mvhd'), 'mvhd');
    const v1 = buf[mvhd.body] === 1;
    const movieScale = buf.readUInt32BE(mvhd.body + (v1 ? 20 : 12));
    const movieDuration = v1 ? Number(buf.readBigUInt64BE(mvhd.body + 24)) : buf.readUInt32BE(mvhd.body + 16);

    const tracks: Mp4Track[] = [];
    const samples: Mp4Sample[] = [];
    /** Each track's units of time per second, for the samples its fragments list. */
    const timescales = new Map<number, number>();
    for (const trak of boxes(buf, moov.body, moov.end).filter((b) => b.type === 'trak')) {
        const tkhd = need(child(buf, trak, 'tkhd'), 'tkhd');
        const id = buf.readUInt32BE(tkhd.body + (buf[tkhd.body] === 1 ? 20 : 12));
        const mdia = need(child(buf, trak, 'mdia'), 'mdia');
        const mdhd = need(child(buf, mdia, 'mdhd'), 'mdhd');
        const timescale = buf.readUInt32BE(mdhd.body + (buf[mdhd.body] === 1 ? 20 : 12));
        const handler = buf.toString('latin1', need(child(buf, mdia, 'hdlr'), 'hdlr').body + 8, need(child(buf, mdia, 'hdlr'), 'hdlr').body + 12);
        const stbl = need(child(buf, need(child(buf, mdia, 'minf'), 'minf'), 'stbl'), 'stbl');
        const stsd = need(child(buf, stbl, 'stsd'), 'stsd');
        const entry = boxes(buf, stsd.body + 8, stsd.end)[0];
        const track: Mp4Track = {
            id, timescale, codec: entry.type,
            type: handler === 'vide' ? 'video' : handler === 'soun' ? 'audio' : 'other',
        };
        if (track.type === 'video') {
            track.width = buf.readUInt16BE(entry.body + 24);
            track.height = buf.readUInt16BE(entry.body + 26);
            const avcC = boxes(buf, entry.body + 78, entry.end).find((b) => b.type === 'avcC');
            if (avcC) track.avcC = buf.subarray(avcC.body, avcC.end);
        } else if (track.type === 'audio') {
            track.channels = buf.readUInt16BE(entry.body + 16);
            track.sampleRate = buf.readUInt32BE(entry.body + 24) / 65536;
            const esds = boxes(buf, entry.body + 28, entry.end).find((b) => b.type === 'esds');
            if (esds) track.audioConfig = esdsConfig(buf, esds);
        }

        const edts = child(buf, trak, 'edts');
        const elst = edts && child(buf, edts, 'elst');
        if (elst) {
            const w = buf[elst.body] === 1;
            let emptySec = 0;
            let mediaStartSec = 0;
            let playsSec = 0;
            const count = buf.readUInt32BE(elst.body + 4);
            for (let i = 0, at = elst.body + 8; i < count; i++, at += w ? 20 : 12) {
                const segment = w ? Number(buf.readBigUInt64BE(at)) : buf.readUInt32BE(at);
                const mediaTime = w ? Number(buf.readBigInt64BE(at + 8)) : buf.readInt32BE(at + 4);
                if (mediaTime === -1) emptySec += segment / movieScale;
                else { mediaStartSec = mediaTime / timescale; playsSec = segment / movieScale; break; }
            }
            track.edit = { emptySec, mediaStartSec, playsSec };
        }
        tracks.push(track);
        timescales.set(id, timescale);

        // Every sample's length in time (stts), offset from its decode time (ctts), size (stsz), chunk (stsc, stco).
        const stts = need(child(buf, stbl, 'stts'), 'stts');
        const deltas: number[] = [];
        for (let i = 0, n = buf.readUInt32BE(stts.body + 4); i < n; i++) {
            const at = stts.body + 8 + i * 8;
            for (let k = buf.readUInt32BE(at); k > 0; k--) deltas.push(buf.readUInt32BE(at + 4));
        }
        const ctts = child(buf, stbl, 'ctts');
        const offsets: number[] = [];
        if (ctts) {
            const signed = buf[ctts.body] === 1;
            for (let i = 0, n = buf.readUInt32BE(ctts.body + 4); i < n; i++) {
                const at = ctts.body + 8 + i * 8;
                for (let k = buf.readUInt32BE(at); k > 0; k--) offsets.push(signed ? buf.readInt32BE(at + 4) : buf.readUInt32BE(at + 4));
            }
        }
        const stsz = need(child(buf, stbl, 'stsz'), 'stsz');
        const fixed = buf.readUInt32BE(stsz.body + 4);
        const count = buf.readUInt32BE(stsz.body + 8);
        const sizes = Array.from({ length: count }, (_, i) => fixed || buf.readUInt32BE(stsz.body + 12 + i * 4));
        const stss = child(buf, stbl, 'stss');
        const sync = stss
            ? new Set(Array.from({ length: buf.readUInt32BE(stss.body + 4) }, (_, i) => buf.readUInt32BE(stss.body + 8 + i * 4) - 1))
            : null;
        const stco = child(buf, stbl, 'stco');
        const co64 = child(buf, stbl, 'co64');
        const chunkOffsets: number[] = [];
        if (stco) for (let i = 0, n = buf.readUInt32BE(stco.body + 4); i < n; i++) chunkOffsets.push(buf.readUInt32BE(stco.body + 8 + i * 4));
        else if (co64) for (let i = 0, n = buf.readUInt32BE(co64.body + 4); i < n; i++) chunkOffsets.push(Number(buf.readBigUInt64BE(co64.body + 8 + i * 8)));
        else throw new Error('MP4: no chunk offsets');
        const stsc = need(child(buf, stbl, 'stsc'), 'stsc');
        const runs = Array.from({ length: buf.readUInt32BE(stsc.body + 4) }, (_, i) => ({
            first: buf.readUInt32BE(stsc.body + 8 + i * 12) - 1, perChunk: buf.readUInt32BE(stsc.body + 12 + i * 12),
        }));
        if (deltas.length !== count) throw new Error(`MP4: track ${id} times ${deltas.length} samples, sizes ${count}`);

        let s = 0;
        let decodeTime = 0;
        for (let c = 0; c < chunkOffsets.length && s < count; c++) {
            const run = [...runs].reverse().find((r) => r.first <= c)!;
            let at = chunkOffsets[c];
            for (let k = 0; k < run.perChunk && s < count; k++, s++) {
                if (at + sizes[s] > buf.length) throw new Error(`MP4: track ${id} sample ${s} runs past the file`);
                samples.push({
                    track: id,
                    time: (decodeTime + (offsets[s] ?? 0)) / timescale,
                    duration: deltas[s] / timescale,
                    keyframe: sync ? sync.has(s) : true,
                    data: buf.subarray(at, at + sizes[s]),
                });
                decodeTime += deltas[s];
                at += sizes[s];
            }
        }
        if (s !== count) throw new Error(`MP4: track ${id} has ${count} samples, its chunks hold ${s}`);
    }
    const fragments = top.filter((b) => b.type === 'moof');
    readFragments(buf, moov, fragments, timescales, samples);
    const end = samples.reduce((m, x) => Math.max(m, x.time + x.duration), 0);
    return {
        // A recorder may leave the movie's length at 0 and write only fragments: then the samples' own end.
        duration: movieDuration ? movieDuration / movieScale : end,
        fastStart, fragmented: fragments.length > 0, brands, tracks, samples,
    };
}

/**
 * The samples listed in a fragmented file's moof boxes (ISO/IEC 14496-12, 8.8): each track fragment's header (tfhd),
 * its first decode time (tfdt) and its runs (trun), with the defaults the moov's mvex gives each track (trex).
 */
function readFragments(buf: Buffer, moov: Box, fragments: Box[], timescales: Map<number, number>, samples: Mp4Sample[]): void {
    const defaults = new Map<number, { duration: number; size: number; flags: number }>();
    const mvex = child(buf, moov, 'mvex');
    if (mvex) {
        for (const trex of boxes(buf, mvex.body, mvex.end).filter((b) => b.type === 'trex')) {
            defaults.set(buf.readUInt32BE(trex.body + 4), {
                duration: buf.readUInt32BE(trex.body + 12), size: buf.readUInt32BE(trex.body + 16), flags: buf.readUInt32BE(trex.body + 20),
            });
        }
    }
    /** Where each track's next sample is decoded, when a fragment doesn't say (no tfdt). */
    const nextDecode = new Map<number, number>();
    for (const moof of fragments) {
        // Without a base offset, a track fragment's data follows the one before it's, the first's the moof itself.
        let dataEnd = moof.start;
        for (const traf of boxes(buf, moof.body, moof.end).filter((b) => b.type === 'traf')) {
            const tfhd = need(child(buf, traf, 'tfhd'), 'tfhd');
            const tf = buf.readUInt32BE(tfhd.body) & 0xffffff;
            const id = buf.readUInt32BE(tfhd.body + 4);
            const timescale = timescales.get(id);
            if (!timescale) throw new Error(`MP4: a fragment of track ${id}, which the moov doesn't have`);
            const d = defaults.get(id) ?? { duration: 0, size: 0, flags: 0 };
            let p = tfhd.body + 8;
            let base = tf & 0x20000 ? moof.start : dataEnd;
            if (tf & 0x1) { base = Number(buf.readBigUInt64BE(p)); p += 8; }
            if (tf & 0x2) p += 4;   // the sample description's index
            let duration = d.duration, size = d.size, flags = d.flags;
            if (tf & 0x8) { duration = buf.readUInt32BE(p); p += 4; }
            if (tf & 0x10) { size = buf.readUInt32BE(p); p += 4; }
            if (tf & 0x20) { flags = buf.readUInt32BE(p); p += 4; }
            const tfdt = child(buf, traf, 'tfdt');
            let decodeTime = tfdt
                ? (buf[tfdt.body] === 1 ? Number(buf.readBigUInt64BE(tfdt.body + 4)) : buf.readUInt32BE(tfdt.body + 4))
                : nextDecode.get(id) ?? 0;
            let at = base;
            for (const trun of boxes(buf, traf.body, traf.end).filter((b) => b.type === 'trun')) {
                const signed = buf[trun.body] === 1;
                const rf = buf.readUInt32BE(trun.body) & 0xffffff;
                const n = buf.readUInt32BE(trun.body + 4);
                let q = trun.body + 8;
                if (rf & 0x1) { at = base + buf.readInt32BE(q); q += 4; }
                let first: number | undefined;
                if (rf & 0x4) { first = buf.readUInt32BE(q); q += 4; }
                for (let i = 0; i < n; i++) {
                    const sd = rf & 0x100 ? buf.readUInt32BE(q) : duration; if (rf & 0x100) q += 4;
                    const sz = rf & 0x200 ? buf.readUInt32BE(q) : size; if (rf & 0x200) q += 4;
                    let sf = rf & 0x400 ? buf.readUInt32BE(q) : flags; if (rf & 0x400) q += 4;
                    if (i === 0 && first !== undefined) sf = first;
                    const cto = rf & 0x800 ? (signed ? buf.readInt32BE(q) : buf.readUInt32BE(q)) : 0; if (rf & 0x800) q += 4;
                    if (at + sz > buf.length) throw new Error(`MP4: track ${id}: a fragment's sample runs past the file`);
                    samples.push({
                        track: id, time: (decodeTime + cto) / timescale, duration: sd / timescale,
                        // sample_is_non_sync_sample: the 16th bit of the sample's flags
                        keyframe: !((sf >>> 16) & 1),
                        data: buf.subarray(at, at + sz),
                    });
                    decodeTime += sd;
                    at += sz;
                }
            }
            dataEnd = at;
            nextDecode.set(id, decodeTime);
        }
    }
}

/** The samples of the first track of a type, in presentation order. */
export function trackSamples(file: Mp4File, type: 'video' | 'audio'): Mp4Sample[] {
    const track = file.tracks.find((t) => t.type === type);
    if (!track) return [];
    return file.samples.filter((s) => s.track === track.id).sort((a, b) => a.time - b.time);
}

/**
 * When the first sound track stops playing, in seconds of the movie: its last packet's end, placed by its edit list
 * where it has one, and no later than the edit lets it play. Null where the file has no sound.
 */
export function soundEndSec(file: Mp4File): number | null {
    const track = file.tracks.find((t) => t.type === 'audio');
    const packets = trackSamples(file, 'audio');
    if (!track || !packets.length) return null;
    const last = packets[packets.length - 1];
    const edit = track.edit ?? { emptySec: 0, mediaStartSec: 0, playsSec: 0 };
    const end = edit.emptySec + last.time + last.duration - edit.mediaStartSec;
    return edit.playsSec > 0 ? Math.min(end, edit.emptySec + edit.playsSec) : end;
}

/**
 * The first sound track's packets in the order the file stores them, in samples of its sound: how far each starts
 * after the one before, and how long each lasts. AAC that plays as it was made steps by 1024 every time, as each
 * packet holds 1024 samples that follow the last packet's.
 */
export function soundPacketSteps(file: Mp4File): { steps: number[]; lengths: number[] } {
    const track = file.tracks.find((t) => t.type === 'audio');
    if (!track) return { steps: [], lengths: [] };
    const rate = track.sampleRate ?? track.timescale;
    const packets = file.samples.filter((s) => s.track === track.id);
    const at = (sec: number) => Math.round(sec * rate);
    return {
        steps: packets.slice(1).map((p, i) => at(p.time) - at(packets[i].time)),
        lengths: packets.map((p) => at(p.duration)),
    };
}

/** The WebCodecs codec string of an H.264 track: avc1 and its profile, constraints and level, from its avcC. */
export function avcCodecString(avcC: Buffer): string {
    const hex = (b: number) => b.toString(16).padStart(2, '0');
    return `avc1.${hex(avcC[1])}${hex(avcC[2])}${hex(avcC[3])}`;
}
