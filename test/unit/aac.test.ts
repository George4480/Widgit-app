// src/runtime/aac.ts: the MP4's AAC sound, each packet placed by its order, less the encoder's lead. The codecs here
// are stand-ins that behave as the encoders seen so far do: FFmpeg's leads by 1024 samples, Apple's primes 2112, and
// WebKit's on Linux led its song by 2624 (a frame of silence given first, then 1600) and stamped every packet it made
// from one block of sound with that block's start (CI, 19 December 2026). The browser tests encode real AAC
// (export.spec.ts, export-smoke.spec.ts).

import { describe, expect, it } from 'vitest';
import {
    AAC_FRAME, AAC_TAIL, CLICK_AT, MAX_LEAD, aacLcConfig, aacPacketsFor, aacPacketTime, audioSpecificConfigOf, clickPlace,
    describesAskedSound, measureLead, readAacConfig, type AacCodec, type DecodedPiece,
} from '../../src/runtime/aac';

const RATE = 44100;

describe('aacLcConfig and readAacConfig', () => {
    it('describes AAC-LC at 44.1 kHz in one channel as the two bytes 12 08, and at 48 kHz in two as 11 90', () => {
        // ISO/IEC 14496-3, 1.6.2.1: object type 2 (5 bits), frequency index (4), channels (4), three flags of 0.
        expect([...aacLcConfig(44100, 1)]).toEqual([0x12, 0x08]);
        expect([...aacLcConfig(48000, 2)]).toEqual([0x11, 0x90]);
    });

    it('reads back what it writes at every rate an AudioSpecificConfig names, and at one it must spell out', () => {
        for (const rate of [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350, 37800]) {
            for (const channels of [1, 2]) {
                expect(readAacConfig(aacLcConfig(rate, channels))).toEqual({ objectType: 2, sampleRate: rate, channels, frameLength: 1024 });
            }
        }
        // A rate the table lacks takes 24 bits of its own: five bytes in all.
        expect(aacLcConfig(37800, 1)).toHaveLength(5);
    });

    it('reads packets of 960 samples, other kinds of AAC, and refuses what it cannot read', () => {
        expect(readAacConfig(Uint8Array.of(0x12, 0x0c))?.frameLength).toBe(960);                   // the frame-length flag set
        expect(readAacConfig(Uint8Array.of(0x2a, 0x08))).toMatchObject({ objectType: 5, frameLength: null }); // HE-AAC (SBR)
        expect(readAacConfig(Uint8Array.of(0x12))).toBeNull();                                     // too short
        expect(readAacConfig(Uint8Array.of(0x16, 0x88))).toBeNull();                               // frequency index 13: reserved
    });
});

/** An ES descriptor, as an MP4's esds box holds one and WebKit gives one for a description: the ASC inside. */
function esDescriptor(asc: Uint8Array, opts: { longSizes?: boolean; flags?: number } = {}): Uint8Array {
    const size = (n: number) => (opts.longSizes ? [0x80, 0x80, 0x80, n] : [n]);
    const info = [0x05, ...size(asc.length), ...asc];
    const config = [0x04, ...size(13 + info.length), 0x40, 0x15, 0, 0, 0, 0, 0x01, 0xf4, 0, 0, 0x01, 0xf4, 0, ...info];
    const optional = opts.flags ? [...(opts.flags & 0x80 ? [0, 1] : []), ...(opts.flags & 0x40 ? [3, 0x61, 0x62, 0x63] : []), ...(opts.flags & 0x20 ? [0, 2] : [])] : [];
    const body = [0, 1, opts.flags ?? 0, ...optional, ...config, 0x06, 0x01, 0x02];
    return Uint8Array.from([0x03, ...size(body.length), ...body]);
}

describe('audioSpecificConfigOf and describesAskedSound', () => {
    const asc = aacLcConfig(RATE, 1);

    it('takes an AudioSpecificConfig as it is, and finds the one inside an ES descriptor', () => {
        expect([...audioSpecificConfigOf(asc)!]).toEqual([...asc]);
        expect([...audioSpecificConfigOf(esDescriptor(asc))!]).toEqual([...asc]);
        // Sizes in four bytes, as some writers give them, and each optional field the ES descriptor's flags announce.
        expect([...audioSpecificConfigOf(esDescriptor(asc, { longSizes: true }))!]).toEqual([...asc]);
        expect([...audioSpecificConfigOf(esDescriptor(asc, { flags: 0xe0 }))!]).toEqual([...asc]);
    });

    it('finds nothing in an ES descriptor cut short', () => {
        const whole = esDescriptor(asc);
        expect(audioSpecificConfigOf(whole.subarray(0, whole.length - 6))).toBeNull();
    });

    it('reads through the contents of an esds box, as WebKit has given them: version and flags, then the ES descriptor', () => {
        const boxed = (bytes: Uint8Array) => Uint8Array.from([0, 0, 0, 0, ...bytes]);
        expect([...audioSpecificConfigOf(boxed(esDescriptor(asc)))!]).toEqual([...asc]);
        expect(describesAskedSound(boxed(esDescriptor(asc)), RATE, 1)).toBe(true);
        expect(describesAskedSound(boxed(esDescriptor(aacLcConfig(48000, 2))), RATE, 1), 'another sound, in a box').toBe(false);
    });

    it('takes what was asked, however described; refuses what says it is something else', () => {
        expect(describesAskedSound(asc, RATE, 1)).toBe(true);
        expect(describesAskedSound(esDescriptor(asc), RATE, 1)).toBe(true);
        expect(describesAskedSound(asc, 48000, 1), 'another rate').toBe(false);
        expect(describesAskedSound(asc, RATE, 2), 'another number of channels').toBe(false);
        expect(describesAskedSound(Uint8Array.of(0x12, 0x0c), RATE, 1), 'packets of 960 samples').toBe(false);
        expect(describesAskedSound(Uint8Array.of(0x2a, 0x08), RATE, 1), 'HE-AAC').toBe(false);
    });

    it('takes a description that says nothing it can read: the click, decoded as what was asked, decides', () => {
        expect(describesAskedSound(null, RATE, 1), 'no description').toBe(true);
        expect(describesAskedSound(new Uint8Array(0), RATE, 1), 'an empty one').toBe(true);
        expect(describesAskedSound(Uint8Array.of(0x03, 0x01), RATE, 1), 'an ES descriptor with nothing in it').toBe(true);
        expect(describesAskedSound(Uint8Array.of(0x00, 0x08), RATE, 1), 'object type 0').toBe(true);
    });
});

describe('aacPacketTime', () => {
    it('starts packet k 1024 × k samples in, less the lead: the first packets before 0, each 1024 samples after the last', () => {
        expect(aacPacketTime(0, 1024, RATE)).toBeCloseTo(-1024 / RATE, 12);
        expect(aacPacketTime(1, 1024, RATE)).toBe(0);
        for (let k = 1; k < 400; k++) expect(aacPacketTime(k, 2624, RATE) - aacPacketTime(k - 1, 2624, RATE)).toBeCloseTo(AAC_FRAME / RATE, 12);
    });
});

describe('aacPacketsFor', () => {
    it('keeps the packets that start before the sound\'s end, the lead counted: all that hold it, and none after', () => {
        // The micro project's 8.5 s at 44.1 kHz, 374850 samples. Through FFmpeg's encoder (lead 1024), 368 packets, the
        // last ending 958 samples after the sound; through WebKit's on Linux (lead 2624), 369, the last ending 382 after.
        expect(aacPacketsFor(374850, 1024)).toBe(368);
        expect(aacPacketsFor(374850, 2624)).toBe(369);
        // A sound that ends where a packet does needs none after it.
        expect(aacPacketsFor(2 * AAC_FRAME, 1024)).toBe(3);
        for (const lead of [0, 1024, 2048, 2112, 2624, MAX_LEAD]) {
            for (const samples of [1, 1023, 1024, 1025, 374850, 374851]) {
                const end = aacPacketsFor(samples, lead) * AAC_FRAME - lead;
                expect(end, `the last packet's end, ${samples} samples led by ${lead}`).toBeGreaterThanOrEqual(samples);
                expect(end - samples, 'less than a packet after the sound').toBeLessThan(AAC_FRAME);
                // Even an encoder that gives a packet only for each whole frame it is given, its lead all its own,
                // gives them all: the sound and the silence given after it (AAC_TAIL) fill them.
                expect(aacPacketsFor(samples, lead) * AAC_FRAME, 'samples in the packets kept, the lead counted')
                    .toBeLessThanOrEqual(samples + AAC_TAIL);
            }
        }
    });
});

/**
 * A stand-in codec. The encoder puts `lead` samples of its own before the sound (priming, and any frame of silence
 * given first) and gives packets of 1024 samples, each holding its samples as plain floats so that the decoder can
 * give them back exactly. It stamps packets as it is told: each with its own place, or each with the start of the
 * block of sound it was made from, as WebKit's did. Its decoder gives back every sample, or holds back the first
 * `held` and says so in its times.
 */
function standIn(opts: {
    lead: number; stamps?: 'own' | 'block'; block?: number; description?: Uint8Array | null; held?: number;
    heldTimes?: 'kept' | 'lost'; loseTheSound?: boolean;
}): AacCodec & { encodedPackets: () => number } {
    let encodedPackets = 0;
    return {
        encodedPackets: () => encodedPackets,
        async encode(planes, sampleRate) {
            const sound = planes[0];
            const made = new Float32Array(Math.max(0, opts.lead) + sound.length);
            if (!opts.loseTheSound) {
                if (opts.lead >= 0) made.set(sound, opts.lead);
                else made.set(sound.subarray(-opts.lead));
            }
            const count = Math.ceil(made.length / AAC_FRAME);
            encodedPackets += count;
            const block = opts.block ?? 8 * AAC_FRAME;
            const packets = Array.from({ length: count }, (_, k) => {
                const samples = new Float32Array(AAC_FRAME);
                samples.set(made.subarray(k * AAC_FRAME, (k + 1) * AAC_FRAME));
                const ownPlace = k * AAC_FRAME - opts.lead;
                const place = opts.stamps === 'block' ? Math.max(0, Math.floor(ownPlace / block) * block) : ownPlace;
                return { data: new Uint8Array(samples.buffer), stamp: Math.round((place / sampleRate) * 1e6) };
            });
            return { packets, description: opts.description === undefined ? aacLcConfig(sampleRate, planes.length) : opts.description };
        },
        async decode(packets, sampleRate) {
            const all = new Float32Array(packets.length * AAC_FRAME);
            packets.forEach((p, k) => all.set(new Float32Array(p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength)), k * AAC_FRAME));
            const held = opts.held ?? 0;
            const pieces: DecodedPiece[] = [];
            // A piece for each packet, the first cut short by what was held back.
            for (let at = held, end = 0; at < all.length; at = end) {
                end = Math.min(all.length, AAC_FRAME * (Math.floor(at / AAC_FRAME) + 1));
                const time = opts.heldTimes === 'lost' ? at - held : at;
                pieces.push({ timestamp: (time / sampleRate) * 1e6, samples: all.slice(at, end) });
            }
            return pieces;
        },
    };
}

describe('measureLead', () => {
    it('finds FFmpeg\'s lead, 1024, and Apple\'s, 2112', async () => {
        expect(await measureLead(standIn({ lead: 1024 }), RATE, 1, 128000)).toBe(1024);
        expect(await measureLead(standIn({ lead: 2112 }), RATE, 2, 128000)).toBe(2112);
    });

    it('finds WebKit\'s on Linux, 2624, whatever its stamps say, and from an ES descriptor', async () => {
        const webkit = standIn({ lead: 2624, stamps: 'block', description: esDescriptor(aacLcConfig(RATE, 1)) });
        expect(await measureLead(webkit, RATE, 1, 128000)).toBe(2624);
    });

    it('finds the lead where the decoder holds back the encoder\'s priming and says so in its times', async () => {
        expect(await measureLead(standIn({ lead: 2112, held: 2112, heldTimes: 'kept' }), RATE, 1, 128000)).toBe(2112);
    });

    it('refuses an output it cannot place: samples held back, and times that do not say where', async () => {
        // Its first piece says it starts at 0, and the rest run on from it: a decoder that held back the start, or one
        // that held back the end? Counted from 0, the click would come out 2112 samples early, and a lead of 0 would
        // pass for a true one. Nothing here tells which, so nothing is placed, and the video is a WebM.
        const codec = standIn({ lead: 2112, held: 2112, heldTimes: 'lost' });
        const pieces = await codec.decode((await codec.encode([new Float32Array(3 * CLICK_AT)], RATE, 128000)).packets.map((p) => p.data), RATE, 1, aacLcConfig(RATE, 1));
        expect(pieces[0].timestamp).toBe(0);
        expect(await measureLead(codec, RATE, 1, 128000)).toBeNull();
    });

    it('refuses an encoder that made something else, lost the click, or led by more than any encoder believed', async () => {
        expect(await measureLead(standIn({ lead: 1024, description: Uint8Array.of(0x12, 0x0c) }), RATE, 1, 128000), '960 samples a packet').toBeNull();
        expect(await measureLead(standIn({ lead: 1024, description: Uint8Array.of(0x2a, 0x08) }), RATE, 1, 128000), 'HE-AAC').toBeNull();
        expect(await measureLead(standIn({ lead: 1024, loseTheSound: true }), RATE, 1, 128000), 'no click').toBeNull();
        expect(await measureLead(standIn({ lead: MAX_LEAD + 512 }), RATE, 1, 128000), 'too long a lead').toBeNull();
        expect(await measureLead(standIn({ lead: -512 }), RATE, 1, 128000), 'the start of the sound lost').toBeNull();
    });
});

describe('clickPlace', () => {
    const piece = (timestamp: number, samples: number[]) => ({ timestamp, samples: Float32Array.from(samples) });

    it('counts every sample where the decoder gave them all', () => {
        const pieces = [piece(0, Array(AAC_FRAME).fill(0)), piece(99, [...Array(10).fill(0), 1, ...Array(AAC_FRAME - 11).fill(0)])];
        // Counted: the decoder's times are not needed, and here they are wrong.
        expect(clickPlace(pieces, 2, RATE)).toBe(AAC_FRAME + 10);
    });

    it('places an output with samples held back by its times, if they run on without a gap', () => {
        const frameUs = (AAC_FRAME / RATE) * 1e6;
        const held = [piece(frameUs, Array(AAC_FRAME).fill(0)), piece(2 * frameUs, [0, 0, 1, ...Array(AAC_FRAME - 3).fill(0)])];
        expect(clickPlace(held, 3, RATE)).toBe(2 * AAC_FRAME + 2);
        // A piece missing, made up by as much more sound at the end: the output still ends where the packets do, but
        // the click, counted, would come a packet early.
        const gap = [piece(frameUs, Array(AAC_FRAME).fill(0)), piece(3 * frameUs, [1, ...Array(2 * AAC_FRAME - 1).fill(0)])];
        expect(clickPlace(gap, 4, RATE), 'a gap between its pieces').toBeNull();
    });

    it('places nothing that is too quiet to be the click, or more sound than the packets held', () => {
        expect(clickPlace([piece(0, [0.1, ...Array(AAC_FRAME - 1).fill(0)])], 1, RATE)).toBeNull();
        expect(clickPlace([piece(0, [1, ...Array(2 * AAC_FRAME - 1).fill(0)])], 1, RATE)).toBeNull();
    });
});

describe('a song through WebKit\'s way of stamping', () => {
    it('placed by order, every packet follows the last by 1024 samples and the song sits on its own samples; by stamps, it would not', async () => {
        const codec = standIn({ lead: 2624, stamps: 'block', block: 240000 });
        const lead = await measureLead(codec, RATE, 1, 128000);
        expect(lead).toBe(2624);
        // Eight seconds and a half, with a mark every half second, given in blocks of up to five seconds as mediabunny gave it.
        const song = new Float32Array(Math.round(8.5 * RATE));
        const marks = Array.from({ length: 17 }, (_, i) => Math.round(i * 0.5 * RATE) + 100);
        for (const m of marks) song[m] = 1;
        const { packets } = await codec.encode([song], RATE, 128000);
        // Its stamps: the fault CI's file showed, runs of packets at one time.
        const stamps = new Set(packets.map((p) => p.stamp));
        expect(stamps.size, 'distinct stamps among the packets').toBeLessThan(5);
        // Placed by order: where each packet's samples fall in the video.
        const placed = new Map<number, number>();
        packets.forEach((p, k) => {
            const start = Math.round(aacPacketTime(k, lead!, RATE) * RATE);
            const samples = new Float32Array(p.data.buffer.slice(p.data.byteOffset, p.data.byteOffset + p.data.byteLength));
            samples.forEach((v, i) => { if (v) placed.set(start + i, v); });
        });
        expect([...placed.keys()].sort((a, b) => a - b), 'each mark at its own sample').toEqual(marks);
    });
});
