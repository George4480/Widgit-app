// The watch an export waits on its video encoder through (KD95): Cancel ends the wait at once, and an encoder that makes
// nothing for ENCODER_STALL_MS of a wait is taken to have failed. Its clock here is the test's.

import { describe, expect, it } from 'vitest';
import { ENCODER_STALL_MS, EncoderStalled, EncoderWatch } from '../../src/runtime/encoder-watch';

class Cancelled extends Error {}

/**
 * A wait this long has gone wrong: the test fails, rather than waiting for good. The clock's pause settles at once, so a
 * watch that never ends its wait would hold the test where its own time limit cannot end it.
 */
const GIVE_UP_MS = 100 * ENCODER_STALL_MS;

/** A clock that moves only when the watch pauses, and runs what is due at each time it reaches. */
function testClock() {
    const due: { at: number; run: () => void }[] = [];
    const c = {
        t: 0,
        hiddenNow: false,
        pauses: 0,
        now: () => c.t,
        hidden: () => c.hiddenNow,
        async pause(ms: number) {
            c.pauses++;
            c.t += Math.max(ms, 1);
            if (c.t > GIVE_UP_MS) throw new Error(`still waiting after ${GIVE_UP_MS} ms`);
            for (const d of due.filter((d) => d.at <= c.t)) {
                due.splice(due.indexOf(d), 1);
                d.run();
            }
            await Promise.resolve();
        },
        /** Run `run` once the clock reaches `at`. */
        when(at: number, run: () => void) {
            due.push({ at, run });
        },
    };
    return c;
}

/** An encoder whose queue the test sets, and whose flush settles when the test says. */
function testEncoder() {
    let settle: { finish: () => void; fail: (e: unknown) => void } | null = null;
    const e = {
        encodeQueueSize: 0,
        flush: () => new Promise<void>((finish, fail) => { settle = { finish, fail }; }),
        finish: () => settle!.finish(),
        fail: (error: unknown) => settle!.fail(error),
    };
    return e;
}

function watchOf(encoder = testEncoder(), clock = testClock(), controller = new AbortController()) {
    const watch = new EncoderWatch(encoder, controller.signal, () => new Cancelled(), clock);
    return { watch, encoder, clock, controller };
}

describe('waiting for the encoder to take the frames given it (drain)', () => {
    it('ends once no more than the number asked for wait, and not while one more does', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 9;
        clock.when(30, () => { encoder.encodeQueueSize = 5; watch.made(); });
        clock.when(60, () => { encoder.encodeQueueSize = 4; watch.made(); });
        await watch.drain(4);
        expect(clock.t).toBe(60);
    });

    it('does not wait when few enough wait already', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 4;
        await watch.drain(4);
        expect(clock.pauses).toBe(0);
    });

    it('takes an encoder that holds them and makes nothing to have stopped, once ENCODER_STALL_MS have passed', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 9;
        await expect(watch.drain(4)).rejects.toBeInstanceOf(EncoderStalled);
        expect(clock.t).toBe(ENCODER_STALL_MS + 1);
    });

    it('does not, while the encoder still makes something now and then', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 9;
        for (let at = 5000; at < 40_000; at += 5000) clock.when(at, () => watch.made());
        clock.when(40_000, () => { encoder.encodeQueueSize = 0; });
        await watch.drain(4);
        expect(clock.t).toBe(40_000);
    });

    it('ends at once on Cancel, with what the caller throws for it', async () => {
        const { watch, encoder, clock, controller } = watchOf();
        encoder.encodeQueueSize = 9;
        clock.when(50, () => controller.abort());
        await expect(watch.drain(4)).rejects.toBeInstanceOf(Cancelled);
        expect(clock.t).toBe(50);
    });

    it('does not count time See Song is hidden: a hidden page\'s timers are slowed', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 9;
        clock.hiddenNow = true;
        clock.when(60_000, () => { clock.hiddenNow = false; });
        await expect(watch.drain(4)).rejects.toBeInstanceOf(EncoderStalled);
        // Shown again at 60 s, it then holds them for ENCODER_STALL_MS.
        expect(clock.t).toBe(60_000 + ENCODER_STALL_MS);
    });
});

describe('waiting for the encoder to finish (flush)', () => {
    it('ends when the encoder has finished', async () => {
        const { watch, encoder, clock } = watchOf();
        clock.when(3000, () => encoder.finish());
        await watch.flush();
        expect(clock.t).toBe(3000);
    });

    it('fails as the encoder\'s own flush fails', async () => {
        const { watch, encoder, clock } = watchOf();
        const broke = new Error('the encoder broke');
        clock.when(200, () => encoder.fail(broke));
        await expect(watch.flush()).rejects.toBe(broke);
    });

    it('takes an encoder that never finishes to have stopped, once ENCODER_STALL_MS have passed since it last made something', async () => {
        const { watch, clock } = watchOf();
        clock.when(4000, () => watch.made());
        await expect(watch.flush()).rejects.toBeInstanceOf(EncoderStalled);
        expect(clock.t).toBeGreaterThan(4000 + ENCODER_STALL_MS);
        expect(clock.t).toBeLessThanOrEqual(4000 + ENCODER_STALL_MS + 10);
    });

    it('ends at once on Cancel, and the flush given up on fails later with nothing left listening', async () => {
        const { watch, encoder, clock, controller } = watchOf();
        clock.when(100, () => controller.abort());
        await expect(watch.flush()).rejects.toBeInstanceOf(Cancelled);
        expect(clock.t).toBeLessThanOrEqual(110);
        // As closing the encoder fails its flush: no unhandled rejection follows.
        encoder.fail(new DOMException('closed', 'AbortError'));
        await new Promise((r) => setTimeout(r, 0));
    });

    it('says Cancel, not a stall, when Cancel comes as the encoder is given up on', async () => {
        const { watch, clock, controller } = watchOf();
        clock.when(ENCODER_STALL_MS + 5, () => controller.abort());
        await expect(watch.flush()).rejects.toBeInstanceOf(Cancelled);
    });
});

describe('the stall clock', () => {
    it('starts when a wait does: time spent drawing frames before it is not held against the encoder', async () => {
        const { watch, encoder, clock } = watchOf();
        clock.t = 60_000;
        encoder.encodeQueueSize = 9;
        clock.when(60_000 + ENCODER_STALL_MS - 10, () => { encoder.encodeQueueSize = 4; });
        await watch.drain(4);
        expect(clock.t).toBe(60_000 + ENCODER_STALL_MS - 10);
    });

    it('starts when a flush does, too', async () => {
        const { watch, encoder, clock } = watchOf();
        clock.t = 60_000;
        clock.when(60_000 + ENCODER_STALL_MS - 10, () => encoder.finish());
        await watch.flush();
        expect(clock.t).toBe(60_000 + ENCODER_STALL_MS - 10);
    });

    it('starts again at each wait', async () => {
        const { watch, encoder, clock } = watchOf();
        encoder.encodeQueueSize = 9;
        clock.when(ENCODER_STALL_MS - 10, () => { encoder.encodeQueueSize = 4; });
        await watch.drain(4);
        encoder.encodeQueueSize = 9;
        clock.when(2 * ENCODER_STALL_MS - 20, () => { encoder.encodeQueueSize = 4; });
        await watch.drain(4);
        expect(clock.t).toBe(2 * ENCODER_STALL_MS - 20);
    });
});
