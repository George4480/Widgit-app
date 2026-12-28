// Plays an activity's sound and keeps the page in step with it: each cue (light this card, show that one, start the
// clock) runs when its sound is heard, allowing for the device's output delay, as the karaoke videos keep their pictures
// in step with the song. One sound at a time: a new one, or stop(), ends the one before and its cues.

import { clamp, SAMPLE_RATE } from './sound';

export interface Cue {
    /** Seconds from the start of the sound. */
    readonly at: number;
    readonly run: () => void;
}

/** How long before it is heard a sound is asked for, so that it starts on a time and not as soon as it can. */
const LEAD_SECONDS = 0.03;
/** How long the sound playing takes to give way to one that takes over from it: as long as the new one's own rise. */
const GIVE_WAY_SECONDS = 0.01;

export class Player {
    private context: AudioContext | null = null;
    private source: AudioBufferSourceNode | null = null;
    private level: GainNode | null = null;
    /** How long after it is asked for the sound playing now was heard: the lead, and the device's own delay. */
    private delay = LEAD_SECONDS;
    private frame = 0;
    private turn = 0;
    private blipBuffer: AudioBuffer | null = null;
    /**
     * When the start of the sound playing now is heard, on the page's clock (performance.now(), the clock of every
     * event's timeStamp), or null with nothing playing: taps are timed from it.
     */
    heardFrom: number | null = null;

    /**
     * How far into the sound playing now a sound asked for now would be heard to start, in seconds: where a sound that
     * takes over from it (play, with `takeOver`) has to begin for nothing to be heard twice or left out. Null with
     * nothing playing.
     */
    takeOverAt(): number | null {
        return this.heardFrom === null ? null : Math.max(0, (performance.now() - this.heardFrom) / 1000 + this.delay);
    }

    /**
     * Play `samples` and run each cue at its time. A device whose audio is asleep (a tablet after its screen was locked)
     * is woken first, so the cues are timed from when the sound really starts; without sound (no audio in the browser,
     * or none within a second) the cues still run on time.
     *
     * With `takeOver`, the sound playing now is not stopped first: it plays on until the new one starts and gives way
     * to it over a moment, so that a sound which carries on from where the old one had got to (takeOverAt) is heard
     * with no gap. The old sound's cues are dropped at once, as they always are.
     */
    async play(samples: Float64Array, cues: readonly Cue[], takeOver = false): Promise<void> {
        const old = takeOver && this.source ? { source: this.source, level: this.level } : null;
        if (old) { this.source = null; this.level = null; }
        /** The old sound ended: at `at` on the audio clock, giving way over a moment; or, with no time, now. */
        const endOld = (at?: number): void => {
            if (!old) return;
            try {
                if (at === undefined || !old.level) old.source.stop();
                else {
                    old.level.gain.setValueAtTime(1, at);
                    old.level.gain.linearRampToValueAtTime(0, at + GIVE_WAY_SECONDS);
                    old.source.stop(at + GIVE_WAY_SECONDS);
                }
            } catch { /* already ended */ }
            const gone = (): void => { old.source.disconnect(); old.level?.disconnect(); };
            if (at === undefined) gone(); else old.source.onended = gone;
        };
        this.stop();
        const turn = this.turn;
        let delay = LEAD_SECONDS;
        let handed = false;
        try {
            this.context ??= new AudioContext();
            const context = this.context;
            if (context.state !== 'running') await Promise.race([context.resume(), new Promise((r) => setTimeout(r, 1000))]);
            if (turn !== this.turn) { endOld(); return; }
            if (context.state === 'running') {
                const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
                buffer.getChannelData(0).set(clamp(samples));
                const source = context.createBufferSource();
                const level = context.createGain();
                source.buffer = buffer;
                source.connect(level);
                level.connect(context.destination);
                const starts = context.currentTime + LEAD_SECONDS;
                source.start(starts);
                endOld(starts);
                handed = true;
                this.source = source;
                this.level = level;
                // What is heard comes out later than it is started, by the device's own delay.
                delay += (context.outputLatency || 0) + (context.baseLatency || 0);
            }
        } catch {
            /* no audio here: the cards still light in time */
        }
        if (!handed) endOld();
        if (turn !== this.turn) return;
        this.delay = delay;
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
        this.level?.disconnect();
        this.source = null;
        this.level = null;
    }
}
