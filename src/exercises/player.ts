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
/**
 * How long the sound playing takes to give way to one that takes over from it, and the new one to come in: a hundredth
 * of a second, too short to hear as a dip and long enough that the loudspeaker is not asked to jump.
 */
const GIVE_WAY_SECONDS = 0.01;

/** A place in the sound playing now, where a sound made to go on from there can take over from it (Player.takeOver). */
export interface TakeOver {
    /** How far into the sound playing now the place is, in seconds: where the sound that takes over has to begin. */
    readonly at: number;
    /** When the place is played, on the audio's clock: null where nothing is sounding (no audio here, or none awake). */
    readonly plays: number | null;
    /** When the place is heard, on the page's clock. */
    readonly heard: number;
    /** Which sound it is a place in: one that has ended or been replaced since is not taken over from. */
    readonly turn: number;
}

export class Player {
    private context: AudioContext | null = null;
    private source: AudioBufferSourceNode | null = null;
    private level: GainNode | null = null;
    /** How long after it is asked for the sound playing now was heard: the lead, and the device's own delay. */
    private delay = LEAD_SECONDS;
    /** When the start of the sound sounding now (`source`) is played, on the audio's clock. */
    private began = 0;
    private frame = 0;
    private turn = 0;
    private blipBuffer: AudioBuffer | null = null;
    /**
     * When the start of the sound playing now is heard, on the page's clock (performance.now(), the clock of every
     * event's timeStamp), or null with nothing playing: taps are timed from it.
     */
    heardFrom: number | null = null;

    /**
     * Ask the device for its audio now, for a sound that is still being made: a browser that gives it only in answer to a
     * press gives it to what the press does at once, and not to a sound played a moment after it. Where there is none, play
     * runs its cues without.
     */
    wake(): void {
        try {
            this.context ??= new AudioContext();
            if (this.context.state !== 'running') void this.context.resume().catch(() => {});
        } catch { /* no audio here */ }
    }

    /**
     * The place in the sound playing now that a sound asked for at once would start at: where a sound that takes over
     * from it (play, with this) has to begin for nothing to be heard twice or left out. Null with nothing playing.
     *
     * The place is kept as a time on the audio's own clock, the one the sound itself runs on. A sound made for it need
     * not be ready at once: however long its making takes, play() starts it where the old sound has got to by then.
     */
    takeOver(): TakeOver | null {
        if (this.heardFrom === null) return null;
        const heard = performance.now() + this.delay * 1000;
        const plays = this.context && this.source ? this.context.currentTime + LEAD_SECONDS : null;
        const at = plays !== null ? plays - this.began : (heard - this.heardFrom) / 1000;
        return { at: Math.max(0, at), plays, heard, turn: this.turn };
    }

    /**
     * Play `samples` and run each cue at its time. A device whose audio is asleep (a tablet after its screen was locked)
     * is woken first, so the cues are timed from when the sound really starts; without sound (no audio in the browser,
     * or none within a second) the cues still run on time.
     *
     * With `over` (takeOver), `samples` is a sound made to go on from that place in the sound playing now, which is not
     * stopped first: it plays on until the new one starts, and then gives way as the new one comes in, the two levels
     * adding up to one all the way. So nothing is heard twice (a note struck in that moment is in both sounds, and is
     * heard once), nothing is left out, and what is heard is never louder than the louder of the two. If the place has
     * gone by when the new sound is ready, it starts that much further in: where the old one is, not behind it. Its
     * cues are timed from the place, and the old sound's cues are dropped at once, as they always are.
     *
     * `pace` is how long the new sound takes over what the old one takes a second over: 1 unless the two are at
     * different tempos (a piece taken up at a new tempo: the old tempo over the new). What has gone by is so much of
     * the old sound, and that much of the music is passed over in the new.
     */
    async play(samples: Float64Array, cues: readonly Cue[], over: TakeOver | null = null, pace = 1): Promise<void> {
        // A place in a sound that has ended or been replaced since is no place to go on from: the new sound starts as any does.
        const taking = over !== null && over.turn === this.turn ? over : null;
        const old = taking && this.source ? { source: this.source, level: this.level } : null;
        if (old) { this.source = null; this.level = null; }
        /** When the place is played and heard, while there is one to keep to. */
        let place = taking ? { plays: taking.plays, heard: taking.heard } : null;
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
        /** How much longer the old sound took over what has gone by than the new one would have: nothing at one tempo. */
        let gained = 0;
        try {
            this.context ??= new AudioContext();
            const context = this.context;
            if (context.state !== 'running') {
                await Promise.race([context.resume(), new Promise((r) => setTimeout(r, 1000))]);
                // Asleep, the old sound was not being heard: there is no place in it to keep to.
                place = null;
            }
            if (turn !== this.turn) { endOld(); return; }
            if (context.state === 'running') {
                const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
                clamp(samples, buffer.getChannelData(0));
                const source = context.createBufferSource();
                const level = context.createGain();
                source.buffer = buffer;
                source.connect(level);
                level.connect(context.destination);
                const starts = context.currentTime + LEAD_SECONDS;
                const plays = place?.plays ?? null;
                // Nothing was sounding at the place: this sound is timed from its own start, as any is.
                if (plays === null) place = null;
                // A sound starts as soon as one can. By then the place it was made for has gone by, if making it took
                // any time: the old sound played on through that. So much of the music is passed over in the new
                // sound, which then starts where the old one is.
                const late = plays === null ? 0 : starts - plays;
                const passed = late * pace;
                gained = late - passed;
                source.start(starts, passed);
                if (over) {
                    // It comes in as the old one gives way: together they are one sound's worth all the way.
                    level.gain.setValueAtTime(0, starts);
                    level.gain.linearRampToValueAtTime(1, starts + GIVE_WAY_SECONDS);
                }
                endOld(starts);
                handed = true;
                this.source = source;
                this.level = level;
                this.began = starts - passed;
                // What is heard comes out later than it is started, by the device's own delay.
                delay += (context.outputLatency || 0) + (context.baseLatency || 0);
            }
        } catch {
            /* no audio here: the cards still light in time */
        }
        if (!handed) endOld();
        if (turn !== this.turn) return;
        this.delay = delay;
        // A sound that takes over is timed from its place, so what the page shows is where the sound is.
        const from = place ? place.heard + gained * 1000 : performance.now() + delay * 1000;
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
            clamp(samples, this.blipBuffer.getChannelData(0));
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
