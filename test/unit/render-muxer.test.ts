import { describe, expect, it } from 'vitest';
import {
    BufferTarget,
    EncodedAudioPacketSource,
    EncodedPacket,
    EncodedVideoPacketSource,
    Output,
    WebMOutputFormat,
} from 'mediabunny';

describe('mediabunny WebM muxing', () => {
    it('muxes VP9 video and Opus audio packets into a valid EBML WebM buffer', async () => {
        const target = new BufferTarget();
        const output = new Output({
            format: new WebMOutputFormat(),
            target,
        });

        const videoSource = new EncodedVideoPacketSource('vp9');
        const audioSource = new EncodedAudioPacketSource('opus');
        output.addVideoTrack(videoSource, { frameRate: 30 });
        output.addAudioTrack(audioSource);
        await output.start();

        await videoSource.add(
            new EncodedPacket(new Uint8Array([0x82, 0x49, 0x83, 0x42, 0x00]), 'key', 0, 1 / 30),
            {
                decoderConfig: {
                    codec: 'vp09.00.10.08',
                    codedWidth: 640,
                    codedHeight: 360,
                },
            },
        );
        await audioSource.add(
            new EncodedPacket(new Uint8Array([0xf8, 0xff, 0xfe]), 'key', 0, 0.02),
            {
                decoderConfig: {
                    codec: 'opus',
                    numberOfChannels: 2,
                    sampleRate: 48000,
                },
            },
        );

        await output.finalize();

        expect(target.buffer).not.toBeNull();
        const bytes = new Uint8Array(target.buffer!);
        // EBML header magic bytes: 0x1A 0x45 0xDF 0xA3
        expect(Array.from(bytes.slice(0, 4))).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
        expect(bytes.byteLength).toBeGreaterThan(64);
    });
});
