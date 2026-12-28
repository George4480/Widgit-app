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
    /** When it was asked to start, how far into its sound, and when to stop: 'at once' for a stop with no time. */
    started: number | null = null;
    passed: number | null = null;
    stopped: number | 'at once' | null = null;
    onended: (() => void) | null = null;
    start(at: number, passed = 0): void { this.started = at; this.passed = passed; }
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
        expect(player.takeOver()).toBeNull();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0, run: () => ran.push('start') }, { at: 0.5, run: () => ran.push('half') }]);
        const context = FakeContext.made[0];
        expect(context.sources).toHaveLength(1);
        expect(context.sources[0].started).toBeCloseTo(10.03, 9);
        // From its own beginning, at its full level from the start: nothing is brought in.
        expect(context.sources[0].passed).toBe(0);
        expect(context.gains[0].gain.asked).toEqual([]);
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
        expect(player.takeOver()).toBeNull();
        now += 5000;
        frame();
        expect(ran).toEqual([]);
        // No audio at all: nothing to start, and the cue is timed from the lead alone.
        vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no audio here'); } });
        const silent = new Player();
        await silent.play(SOUND, [{ at: 0.2, run: () => ran.push('silent cue') }]);
        expect(silent.heardFrom).toBeCloseTo(now + 30, 6);
        now += 240;
        frame();
        expect(ran).toEqual(['silent cue']);
        // Even so there is a place to go on from, on the page's clock, and what goes on from it is timed from that
        // place however long it took to make: the cards stay in step though nothing is heard.
        const place = silent.takeOver()!;
        expect(place).toMatchObject({ at: expect.closeTo(0.24, 9), plays: null, heard: now + 30 });
        now += 200;
        await silent.play(SOUND, [{ at: 0.3, run: () => ran.push('went on') }], place);
        expect(silent.heardFrom).toBeCloseTo(place.heard, 9);
        // The cue is three tenths of a second after the place is heard, not after the sound was ready.
        now = place.heard + 299;
        frame();
        expect(ran).toEqual(['silent cue']);
        now = place.heard + 301;
        frame();
        expect(ran).toEqual(['silent cue', 'went on']);
    });
});

describe('a sound that takes over from the one playing', () => {
    /** A level at a time, from what was asked of it: 1 where nothing was asked. */
    const levelAt = (asked: FakeParam['asked'], t: number): number => {
        if (asked.length === 0) return 1;
        const [a, b] = asked;
        return t <= a.at ? a.value : t >= b.at ? b.value : a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at);
    };

    it('the place to take over at: as far into the old sound as a sound asked for now would start, on the audio\'s own clock', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        // Asked for the moment the old one was: the new one would start as the old one does.
        expect(player.takeOver()).toEqual({ at: expect.closeTo(0, 9), plays: expect.closeTo(10.03, 9), heard: expect.closeTo(1000 + DELAY * 1000, 6), turn: expect.any(Number) });
        // Four tenths of a second on by the audio's clock. The page's clock has run a little differently (the two
        // drift, and a busy page reads its own late): it is the audio's that says where the sound is.
        context.currentTime += 0.4;
        now += 437;
        const place = player.takeOver()!;
        expect(place.at).toBeCloseTo(0.4, 9);
        expect(place.plays).toBeCloseTo(10.43, 9);
        expect(place.heard).toBeCloseTo(now + DELAY * 1000, 6);
    });

    it('the old sound plays on until the new one starts, then gives way as the new one comes in: no gap, nothing cut off, and never more than one sound\'s worth', async () => {
        const player = new Player();
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 1, run: () => ran.push('old') }]);
        const context = FakeContext.made[0];
        context.currentTime = 12;
        now += 2000;
        await player.play(SOUND, [{ at: 0, run: () => ran.push('new') }], player.takeOver());
        const [old, next] = context.sources;
        const [oldLevel, nextLevel] = context.gains;
        // The new one starts a moment ahead, as any sound does, at the place it was made for: from its own beginning.
        expect(next.started).toBeCloseTo(12.03, 9);
        expect(next.passed).toBeCloseTo(0, 9);
        // The old one is not stopped at once: it is at its full level until the new one starts, and silent a hundredth of a second after.
        expect(old.stopped).toBeCloseTo(12.04, 9);
        expect(oldLevel.gain.asked).toEqual([{ how: 'set', value: 1, at: next.started }, { how: 'ramp', value: 0, at: old.stopped }]);
        expect(old.connected).toBe(1);
        // The new one comes in over the same hundredth of a second, from nothing to its full level.
        expect(nextLevel.gain.asked).toEqual([{ how: 'set', value: 0, at: next.started }, { how: 'ramp', value: 1, at: old.stopped }]);
        // All the way through, the two levels add up to one: a note struck in that moment, which is in both sounds,
        // is heard once and at its own level, and two sounds each under the ceiling cannot pass it together.
        for (const t of [11.9, 12.03, 12.0325, 12.035, 12.0375, 12.04, 12.5]) {
            const [was, is] = [t < 12.03 ? 1 : levelAt(oldLevel.gain.asked, t), t < 12.03 ? 0 : levelAt(nextLevel.gain.asked, t)];
            expect(was + is, `at ${t}`).toBeCloseTo(1, 9);
            expect(Math.min(was, is), `at ${t}`).toBeGreaterThanOrEqual(0);
        }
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

    it('a new sound that took time to make starts where the old one has got to by then, not behind it by the making', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        const [old] = context.sources;
        // A second into the old sound, the place to go on from is asked.
        context.currentTime += 1;
        now += 1000;
        const place = player.takeOver()!;
        expect(place.at).toBeCloseTo(1, 9);
        // Making the sound for that place takes a fifth of a second, and the old sound plays on through it.
        context.currentTime += 0.2;
        now += 200;
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0.25, run: () => ran.push('cue') }], place);
        const next = context.sources[1];
        // It starts as soon as a sound can, and passes over what the old one has played since the place: when it
        // starts, both are at the same place in the music.
        expect(next.started).toBeCloseTo(11.23, 9);
        expect(next.passed).toBeCloseTo(0.2, 9);
        expect(place.at + next.passed!).toBeCloseTo(next.started! - old.started!, 9);
        expect(old.stopped).toBeCloseTo(11.24, 9);
        // Its cues are timed from the place, not from when it was ready: a quarter of a second after the place is heard.
        expect(player.heardFrom).toBeCloseTo(place.heard, 9);
        now = place.heard + 249;
        frame();
        expect(ran).toEqual([]);
        now = place.heard + 251;
        frame();
        expect(ran).toEqual(['cue']);
        // And the place after that is worked out from the same beginning: a further half second of sound is a half second on.
        context.currentTime += 0.5;
        expect(player.takeOver()!.at).toBeCloseTo((11.2 + 0.5 + 0.03) - (11.23 - 0.2), 9);
    });

    it('taken up at another tempo, what has gone by is passed over as so much music: the place in the piece is kept, and the cues with it', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        context.currentTime += 1;
        now += 1000;
        const place = player.takeOver()!;
        // The new sound is of the same piece at 100 where the old one is at 80: what the old one takes a second
        // over, the new one takes eight tenths of a second over. It takes a quarter of a second to make.
        context.currentTime += 0.25;
        now += 250;
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0.5, run: () => ran.push('cue') }], place, 80 / 100);
        const next = context.sources[1];
        expect(next.started).toBeCloseTo(11.28, 9);
        // A quarter of a second of the old sound has gone by since the place: a fifth of a second of the new.
        expect(next.passed).toBeCloseTo(0.2, 9);
        // What is a fifth of a second into the new sound is heard a quarter of a second after the place is: so its
        // own beginning would have been heard a twentieth of a second after the place, and its cues are timed from there.
        expect(player.heardFrom).toBeCloseTo(place.heard + 50, 6);
        now = place.heard + 50 + 499;
        frame();
        expect(ran).toEqual([]);
        now = place.heard + 50 + 501;
        frame();
        expect(ran).toEqual(['cue']);
        // The next place is so far into the new sound: the fifth of a second passed over, what it will have played
        // by the time a sound asked for now starts (it started at 11.28, and that is at 11.68).
        context.currentTime += 0.4;
        expect(player.takeOver()!.at).toBeCloseTo(0.2 + (11.68 - 11.28), 9);
    });

    it('a new sound that was ready in good time starts exactly at its place, with nothing passed over', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        context.currentTime += 1;
        const place = player.takeOver()!;
        // The audio's clock has not moved on when the sound is ready (it moves in steps): the place is still ahead.
        await player.play(SOUND, [], place);
        expect(context.sources[1].started).toBeCloseTo(place.plays!, 9);
        expect(context.sources[1].passed).toBeCloseTo(0, 9);
    });

    it('a place in a sound that has ended or been replaced since is not gone on from: the sound starts as any does', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        const stale = player.takeOver()!;
        await player.play(SOUND, []);
        context.currentTime += 3;
        now += 3000;
        await player.play(SOUND, [], stale);
        const [, second, third] = context.sources;
        // The sound playing is ended at once, not left to give way at a time that means nothing to it.
        expect(second.stopped).toBe('at once');
        expect(third.started).toBeCloseTo(13.03, 9);
        expect(third.passed).toBe(0);
        expect(player.heardFrom).toBeCloseTo(now + DELAY * 1000, 6);
        // It was made to come in, so it does, though there is nothing for it to come in over.
        expect(context.gains[2].gain.asked).toEqual([{ how: 'set', value: 0, at: 13.03 }, { how: 'ramp', value: 1, at: expect.closeTo(13.04, 9) }]);
    });

    it('where the new sound cannot start, the old one is not left playing on with nothing to stop it', async () => {
        // The audio has gone to sleep under a sound that is playing, and does not wake.
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        const place = player.takeOver();
        context.state = 'suspended';
        context.wakes = false;
        const ran: string[] = [];
        await player.play(SOUND, [{ at: 0, run: () => ran.push('new') }], place);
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
        const from = other.takeOver();
        audio.state = 'suspended';
        let wake = (): void => undefined;
        audio.held = new Promise<void>((done) => { wake = done; });
        const taking = other.play(SOUND, [], from);
        const last = other.play(SOUND, []);
        wake();
        await Promise.all([taking, last]);
        expect(audio.sources).toHaveLength(2);
        expect(audio.sources[0].stopped).toBe('at once');
        expect(audio.sources[1].stopped).toBeNull();
        expect(audio.sources[1].started).not.toBeNull();
    });

    it('audio that had to be woken is not kept to a place in a sound nobody was hearing: the new sound is timed from its own start', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        const place = player.takeOver()!;
        // The audio goes to sleep (its clock stops with it) and is woken half a second later by the next sound.
        context.state = 'suspended';
        now += 500;
        await player.play(SOUND, [], place);
        const next = context.sources[1];
        expect(next.started).toBeCloseTo(10.03, 9);
        expect(next.passed).toBe(0);
        expect(player.heardFrom).toBeCloseTo(now + DELAY * 1000, 6);
    });

    it('a place where nothing was sounding (the audio would not wake) is kept to on the page\'s clock only until there is sound: then the sound is timed from its own start', async () => {
        // Only the wait for the audio to wake is the test's to move on: the page's clock stays the one above.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            const player = new Player();
            const context = new FakeContext();
            FakeContext.made = [];
            vi.stubGlobal('AudioContext', class { constructor() { return context; } });
            context.state = 'suspended';
            context.wakes = false;
            // The first sound is asked for and the audio does not wake within a second: its cues run all the same.
            const first = player.play(SOUND, []);
            await vi.advanceTimersByTimeAsync(1000);
            await first;
            expect(context.sources).toHaveLength(0);
            const place = player.takeOver()!;
            expect(place.plays).toBeNull();
            expect(place.heard).toBeCloseTo(now + 30, 6);
            // Now it wakes by itself, late (the browser answers the asking after the player has stopped waiting).
            // The sound made for that place starts as any sound does, and is timed from when it is heard.
            context.state = 'running';
            now += 300;
            await player.play(SOUND, [], place);
            expect(context.sources).toHaveLength(1);
            expect(context.sources[0].passed).toBe(0);
            expect(player.heardFrom).toBeCloseTo(now + DELAY * 1000, 6);
        } finally { vi.useRealTimers(); }
    });

    it('a sound taken over twice in a moment leaves none playing on', async () => {
        const player = new Player();
        await player.play(SOUND, []);
        const context = FakeContext.made[0];
        await player.play(SOUND, [], player.takeOver());
        await player.play(SOUND, [], player.takeOver());
        const [first, second, third] = context.sources;
        expect(first.stopped).toBeCloseTo(10.04, 9);
        expect(second.stopped).toBeCloseTo(10.04, 9);
        expect(third.stopped).toBeNull();
    });
});
