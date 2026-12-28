// The player that sounds an activity, a practice and a piece (src/exercises/player.ts), on an audio clock of the test's
// own: when a sound is started and stopped, and what a sound that takes over from the one playing does to it. No
// browser, and nothing heard: what is asked of the audio, and when.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../../src/exercises/player';

/** What was asked of one thing that changes over time (a level): each value, and the time it is for. */
class FakeParam {
    readonly asked: { how: 'set' | 'ramp'; value: number; at: number }[] = [];
    setValueAtTime(value: number, at: number): void { this.asked.push({ how: 'set', value, at }); }
    linearRampToValueAtTime(value: number, at: number): void { this.asked.push({ how: 'ramp', value, at }); }
}
class FakeNode {
    connected = 0;
    connect(): void { this.connected++; }
    disconnect(): void { this.connected = 0; }
}
class FakeGain extends FakeNode { readonly gain = new FakeParam(); }
class FakeSource extends FakeNode {
    buffer: { length: number } | null = null;
    /** When it was asked to start, and to stop: 'at once' for a stop with no time. */
    started: number | null = null;
    stopped: number | 'at once' | null = null;
    onended: (() => void) | null = null;
    start(at: number): void { this.started = at; }
    stop(at?: number): void { this.stopped = at ?? 'at once'; }
}
class FakeContext {
    static made: FakeContext[] = [];
    state = 'running';
    currentTime = 10;
    readonly outputLatency = 0.02;
    readonly baseLatency = 0.005;
    readonly destination = {};
    readonly sources: FakeSource[] = [];
    readonly gains: FakeGain[] = [];
    constructor() { FakeContext.made.push(this); }
    /** Whether asking the audio to wake wakes it; and, where the test holds it, when that is answered. */
    wakes = true;
    held: Promise<void> | null = null;
    resume(): Promise<void> {
        const woken = (): void => { if (this.wakes) this.state = 'running'; };
        if (this.held) return this.held.then(woken);
        woken();
        return Promise.resolve();
    }
    createBuffer(_channels: number, length: number): { length: number; getChannelData: () => Float32Array } {
        const data = new Float32Array(length);
        return { length, getChannelData: () => data };
    }
    createBufferSource(): FakeSource { const s = new FakeSource(); this.sources.push(s); return s; }
    createGain(): FakeGain { const g = new FakeGain(); this.gains.push(g); return g; }
}

/** The page's clock, in milliseconds, and the frames asked for: the test moves both. */
let now = 0;
let frames: (() => void)[] = [];
const frame = (): void => { const run = frames; frames = []; for (const f of run) f(); };

beforeEach(() => {
    now = 1000;
    frames = [];
    FakeContext.made = [];
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames.push(f); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const SOUND = new Float64Array(44100);
/** The delay between asking for a sound and hearing it: the lead it is started with, and the device's own. */
const DELAY = 0.03 + 0.02 + 0.005;

describe('a sound is played, and its cues run when it is heard', () => {
    it('it is started a moment ahead on the audio clock, through a level of its own, and timed from when it is heard', async () => {
        const player = new Player();
        expect(player.takeOverAt()).toBeNull();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0, run: () => ran.push('start') }, { at: 0.5, run: () => ran.push('half') }]);
        const context = FakeContext.made[0];
        expect(context.sources).toHaveLength(1);
        expect(context.sources[0].started).toBeCloseTo(10.03, 9);
        expect(context.sources[0].buffer?.length).toBe(44100);
        expect([context.sources[0].connected, context.gains[0].connected]).toEqual([1, 1]);
        expect(player.heardFrom).toBeCloseTo(1000 + DELAY * 1000, 6);
        // Nothing has been heard yet: no cue has run. When the start is heard, the first does; half a second on, the second.
        expect(ran).toEqual([]);
        now += DELAY * 1000;
        frame();
        expect(ran).toEqual(['start']);
        now += 500;
        frame();
        expect(ran).toEqual(['start', 'half']);
    });

    it('a new sound ends the one before at once, and its cues', async () => {
        const player = new Player();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 1, run: () => ran.push('old') }]);
        await player.play(SOUND, [{ at: 0, run: () => ran.push('new') }]);
        const [old, next] = FakeContext.made[0].sources;
        expect(old.stopped).toBe('at once');
        expect(old.connected).toBe(0);
        expect(next.stopped).toBeNull();
        now += 5000;
        frame();
        expect(ran).toEqual(['new']);
    });

    it('stop ends the sound and drops its cues; with no audio in the browser the cues still run on time', async () => {
        const player = new Player();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0.2, run: () => ran.push('cue') }]);
        player.stop();
        expect(FakeContext.made[0].sources[0].stopped).toBe('at once');
        expect(player.heardFrom).toBeNull();
        expect(player.takeOverAt()).toBeNull();
        now += 5000;
        frame();
        expect(ran).toEqual([]);
        // No audio at all: nothing to start, and the cue is timed from the lead alone.
        vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no audio here'); } });
        const silent = new Player();
        await silent.play(SOUND, [{ at: 0.2, run: () => ran.push('silent cue') }], true);
        expect(silent.heardFrom).toBeCloseTo(now + 30, 6);
        now += 240;
        frame();
        expect(ran).toEqual(['silent cue']);
    });
});

describe('a sound that takes over from the one playing', () => {
    it('where it has to begin: as far into the old sound as will have been heard when the new one is', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        // Asked for the moment the old one was: the new one would be heard as the old one starts to be.
        expect(player.takeOverAt()).toBeCloseTo(0, 9);
        // Four tenths of a second after the old sound was first heard, a sound asked for now is heard a delay later.
        now += DELAY * 1000 + 400;
        expect(player.takeOverAt()).toBeCloseTo(0.4 + DELAY, 9);
    });

    it('the old sound plays on until the new one starts, and gives way to it over a hundredth of a second: no gap, and nothing cut off', async () => {
        const player = new Player();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 1, run: () => ran.push('old') }]);
        const context = FakeContext.made[0];
        context.currentTime = 12;
        await player.play(SOUND, [{ at: 0, run: () => ran.push('new') }], true);
        const [old, next] = context.sources;
        const [oldLevel, nextLevel] = context.gains;
        // The new one starts a moment ahead, as any sound does.
        expect(next.started).toBeCloseTo(12.03, 9);
        // The old one is not stopped at once: it is at its full level until the new one starts, and silent a hundredth of a second after.
        expect(old.stopped).toBeCloseTo(12.04, 9);
        expect(oldLevel.gain.asked).toEqual([{ how: 'set', value: 1, at: next.started }, { how: 'ramp', value: 0, at: old.stopped }]);
        expect(old.connected).toBe(1);
        // The new one is at its own full level throughout: what carries on in it comes in by its own samples.
        expect(nextLevel.gain.asked).toEqual([]);
        // The old sound's cues are dropped at once, as they always are.
        now += 5000;
        frame();
        expect(ran).toEqual(['new']);
        // Ended, the old sound is taken off the audio.
        old.onended?.();
        expect([old.connected, oldLevel.connected]).toEqual([0, 0]);
        // The new sound is the one a later stop ends.
        player.stop();
        expect(next.stopped).toBe('at once');
    });

    it('where the new sound cannot start, the old one is not left playing on with nothing to stop it', async () => {
        // The audio has gone to sleep under a sound that is playing, and does not wake.
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        context.state = 'suspended';
        context.wakes = false;
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0, run: () => ran.push('new') }], true);
        // No new sound was started; the old one is ended, and the cues still run on time.
        expect(context.sources).toHaveLength(1);
        expect(context.sources[0].stopped).toBe('at once');
        expect(context.sources[0].connected).toBe(0);
        now += 100;
        frame();
        expect(ran).toEqual(['new']);

        // A sound that takes over is itself overtaken while the audio is being woken: the one it was to take over
        // from is ended all the same, and only the last sound asked for is started.
        FakeContext.made = [];
        const other = new Player();
        await other.play(SOUND, []);
        const audio = FakeContext.made[0];
        audio.state = 'suspended';
        let wake = (): void => undefined;
        audio.held = new Promise<void>((done) => { wake = done; });
        const taking = other.play(SOUND, [], true);
        const last = other.play(SOUND, []);
        wake();
        await Promise.all([taking, last]);
        expect(audio.sources).toHaveLength(2);
        expect(audio.sources[0].stopped).toBe('at once');
        expect(audio.sources[1].stopped).toBeNull();
        expect(audio.sources[1].started).not.toBeNull();
    });

    it('with nothing playing, taking over is playing; and a sound taken over twice in a moment leaves none playing on', async () => {
        const player = new Player();
        await player.play(SOUND, [], true);
        const context = FakeContext.made[0];
        expect(context.sources).toHaveLength(1);
        expect(context.sources[0].stopped).toBeNull();
        await player.play(SOUND, [], true);
        await player.play(SOUND, [], true);
        const [first, second, third] = context.sources;
        expect(first.stopped).toBeCloseTo(10.04, 9);
        expect(second.stopped).toBeCloseTo(10.04, 9);
        expect(third.stopped).toBeNull();
    });
});
