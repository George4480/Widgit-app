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
    private blipBuffer: AudioBuffer | null = null;
    /**
     * When the start of the sound playing now is heard, on the page's clock (performance.now(), the clock of every
     * event's timeStamp), or null with nothing playing: taps are timed from it.
     */
    heardFrom: number | null = null;

    /**
     * Play `samples` and run each cue at its time. A device whose audio is asleep (a tablet after its screen was locked)
     * is woken first, so the cues are timed from when the sound really starts; without sound (no audio in the browser,
     * or none within a second) the cues still run on time.
     */
    async play(samples: Float64Array, cues: readonly Cue[]): Promise<void> {
        this.stop();
        const turn = this.turn;
        const lead = 0.03;
        let delay = lead;
        try {
            this.context ??= new AudioContext();
            const context = this.context;
            if (context.state !== 'running') await Promise.race([context.resume(), new Promise((r) => setTimeout(r, 1000))]);
            if (turn !== this.turn) return;
            if (context.state === 'running') {
                const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
                buffer.getChannelData(0).set(clamp(samples));
                const source = context.createBufferSource();
                source.buffer = buffer;
                source.connect(context.destination);
                source.start(context.currentTime + lead);
                this.source = source;
                // What is heard comes out later than it is started, by the device's own delay.
                delay += (context.outputLatency || 0) + (context.baseLatency || 0);
            }
        } catch {
            /* no audio here: the cards still light in time */
        }
        if (turn !== this.turn) return;
        const from = performance.now() + delay * 1000;
        this.heardFrom = from;
        const pending = [...cues].sort((a, b) => a.at - b.at);
        const tick = () => {
            if (turn !== this.turn) return;
            const now = (performance.now() - from) / 1000;
            while (pending.length && pending[0].at <= now) pending.shift()!.run();
            if (pending.length) this.frame = requestAnimationFrame(tick);
        };
        tick();
    }

    /** A short sound at once, over whatever is playing (a tap's knock): nothing if the audio is not running. */
    blip(samples: Float64Array): void {
        const context = this.context;
        if (!context || context.state !== 'running') return;
        if (!this.blipBuffer) {
            this.blipBuffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
            this.blipBuffer.getChannelData(0).set(clamp(samples));
        }
        const source = context.createBufferSource();
        source.buffer = this.blipBuffer;
        source.connect(context.destination);
        source.start();
    }

    /** Stop the sound and drop the cues not yet run. */
    stop(): void {
        this.turn++;
        this.heardFrom = null;
        cancelAnimationFrame(this.frame);
        try { this.source?.stop(); } catch { /* already ended */ }
        this.source?.disconnect();
        this.source = null;
    }
}
