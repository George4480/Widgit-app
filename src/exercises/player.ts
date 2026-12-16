// Plays an activity's sound and keeps the page in step with it: each cue (light this card, show that one, start the
// clock) runs when its sound is heard, allowing for the device's output delay, as the karaoke videos keep their pictures
// in step with the song. One sound at a time: a new one, or stop(), ends the one before and its cues.

import { clamp, SAMPLE_RATE } from './sound';

export interface Cue {
    /** Seconds from the start of the sound. */
    readonly at: number;
    readonly run: () => void;
}

export class Player {
    private context: AudioContext | null = null;
    private source: AudioBufferSourceNode | null = null;
    private frame = 0;
    private turn = 0;

    /** Play `samples` and run each cue at its time. Without sound (no audio in the browser) the cues still run on time. */
    play(samples: Float64Array, cues: readonly Cue[]): void {
        this.stop();
        const turn = this.turn;
        const lead = 0.03;
        let delay = lead;
        try {
            this.context ??= new AudioContext();
            void this.context.resume();
            const buffer = this.context.createBuffer(1, samples.length, SAMPLE_RATE);
            buffer.getChannelData(0).set(clamp(samples));
            const source = this.context.createBufferSource();
            source.buffer = buffer;
            source.connect(this.context.destination);
            source.start(this.context.currentTime + lead);
            this.source = source;
            // What is heard comes out later than it is started, by the device's own delay.
            delay += (this.context.outputLatency || 0) + (this.context.baseLatency || 0);
        } catch {
            /* no audio here: the cards still light in time */
        }
        const from = performance.now() + delay * 1000;
        const pending = [...cues].sort((a, b) => a.at - b.at);
        const tick = () => {
            if (turn !== this.turn) return;
            const now = (performance.now() - from) / 1000;
            while (pending.length && pending[0].at <= now) pending.shift()!.run();
            if (pending.length) this.frame = requestAnimationFrame(tick);
        };
        tick();
    }

    /** Stop the sound and drop the cues not yet run. */
    stop(): void {
        this.turn++;
        cancelAnimationFrame(this.frame);
        try { this.source?.stop(); } catch { /* already ended */ }
        this.source?.disconnect();
        this.source = null;
    }
}
