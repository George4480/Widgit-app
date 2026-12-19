// The browser tests' WebM reader (test/e2e/support/webm.ts): which muxer a file names. The export tests tell a video
// encoded frame by frame (Mediabunny) from one recorded as it played (Chrome) by it.
import { describe, expect, it } from 'vitest';
import { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Output, WebMOutputFormat } from 'mediabunny';
import { webmMuxingApp } from '../e2e/support/webm';

/** Matroska's dates count nanoseconds from here. */
const EBML_EPOCH = Date.UTC(2001, 0, 1);
/** The first millisecond from `from` at which a file's DateUTC ends in 4D 80, the MuxingApp element's ID. */
function idInDateAfter(from: number): number {
    for (let ms = from; ; ms++) if (((BigInt(ms - EBML_EPOCH) * 1_000_000n) & 0xffffn) === 0x4d80n) return ms;
}
/** 19 December 2026, 03:00 UTC: the day a full browser run made such a file. */
const DAY = Date.UTC(2026, 11, 19, 3);

/** A WebM from the app's muxer, made at this time: one VP9 frame. */
async function webmMadeAt(ms: number): Promise<Buffer> {
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    output.setMetadataTags({ creationTime: new Date(ms) });
    const video = new EncodedVideoPacketSource('vp9');
    output.addVideoTrack(video, { frameRate: 30 });
    await output.start();
    await video.add(new EncodedPacket(new Uint8Array([0x82, 0x49, 0x83, 0x42, 0x00]), 'key', 0, 1 / 30), {
        decoderConfig: { codec: 'vp09.00.10.08', codedWidth: 640, codedHeight: 360 },
    });
    await output.finalize();
    return Buffer.from(target.buffer!);
}

/** An element whose body is shorter than 127 bytes. */
function element(id: number[], body: number[] | Buffer): Buffer {
    return Buffer.concat([Buffer.from(id), Buffer.from([0x80 | body.length]), Buffer.from(body)]);
}
const EBML_HEADER = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], Buffer.from('webm')));
const SEGMENT = [0x18, 0x53, 0x80, 0x67];
/** The size MediaRecorder gives a Segment it is still writing. */
const UNKNOWN_SIZE = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const INFO = [0x15, 0x49, 0xa9, 0x66];
const MUXING_APP = [0x4d, 0x80];
const DATE_UTC = [0x44, 0x61];
const VOID = [0xec];

describe('the muxer a WebM names (webmMuxingApp)', () => {
    it('is read from a file made in the millisecond whose date ends in the element\'s own ID', async () => {
        const made = idInDateAfter(DAY);
        const file = await webmMadeAt(made);
        // The date's last two bytes, then the element itself: a search for the ID finds the date first.
        const twice = Buffer.from([0x4d, 0x80, 0x4d, 0x80]);
        expect(file.indexOf(twice), 'the date ends in 4D 80, just before the element').toBeGreaterThan(0);
        expect(webmMuxingApp(file)).toMatch(/^Mediabunny v\d/);
    });

    it('is read from a file made at any other time', async () => {
        const made = idInDateAfter(DAY) + 1;
        const file = await webmMadeAt(made);
        const twice = Buffer.from([0x4d, 0x80, 0x4d, 0x80]);
        expect(file.indexOf(twice), 'the date does not end in 4D 80').toBe(-1);
        expect(webmMuxingApp(file)).toMatch(/^Mediabunny v\d/);
    });

    it('is read from a Segment of unknown size, as MediaRecorder writes it', () => {
        const info = element(INFO, element(MUXING_APP, Buffer.from('Chrome')));
        const file = Buffer.concat([EBML_HEADER, Buffer.from(SEGMENT), Buffer.from(UNKNOWN_SIZE), info]);
        expect(webmMuxingApp(file)).toBe('Chrome');
    });

    it('is null for a WebM that names none, though another element holds the ID\'s bytes', () => {
        // A date ending in 4D 80, then a Void, whose ID a search for the MuxingApp's took for its size.
        const info = element(INFO, element(DATE_UTC, [0x0b, 0x5e, 0xe3, 0x67, 0xfc, 0xc6, 0x4d, 0x80]));
        const file = Buffer.concat([EBML_HEADER, element(SEGMENT, Buffer.concat([info, element(VOID, [0x00])]))]);
        expect(webmMuxingApp(file)).toBeNull();
    });

    it('throws for a damaged WebM, as parseWebm does: an element of unknown size that holds no others', () => {
        const info = element(INFO, element(MUXING_APP, Buffer.from('Chrome')));
        const voidOfUnknownSize = Buffer.from([...VOID, ...UNKNOWN_SIZE]);
        const file = Buffer.concat([EBML_HEADER, Buffer.from(SEGMENT), Buffer.from(UNKNOWN_SIZE), voidOfUnknownSize, info]);
        expect(() => webmMuxingApp(file)).toThrow(/unknown size for element 0xec/);
    });

    it('is null for a file that is not a WebM', () => {
        const mp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
        expect(webmMuxingApp(mp4)).toBeNull();
        expect(webmMuxingApp(Buffer.alloc(0))).toBeNull();
    });
});
