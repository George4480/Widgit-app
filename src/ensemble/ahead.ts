// The sound of the piece on show, worked out before Play asks for it.
//
// Working out what a long piece sounds like takes a slow device seconds (src/teach/arrangement.ts, mixing). It is done a
// step at a time from the moment the piece is on show, while the page has nothing else to do, and again after every change,
// for what is new. So Play finds it done. Pressed sooner, Play waits for the rest, and the page is drawn and answers what is
// pressed all the while (whenReady). What cannot wait, a change to a piece that is playing, has the rest done there and
// then (mix).
//
// Nothing of the page is here. When to go on is asked of whoever made it (Turns), so a test can give the turns itself.

import type { Arrangement, Hear } from '../music/arrangement';
import { mixing, type Mix, type Mixer, type Mixing, type Sounds } from '../teach/arrangement';

/** When there is a turn to do some of the work. */
export interface Turns {
    /** Once the page has nothing else to do. */
    idle: (run: () => void) => void;
    /** At once, after what has been pressed meanwhile has been answered. */
    soon: (run: () => void) => void;
    /** The time, in thousandths of a second. */
    readonly now: () => number;
}

/**
 * How long a turn goes on for, in thousandths of a second: no step is begun after it. While nobody is waiting it is short,
 * so that whatever is done to the page then is answered as soon as ever; and with Play pressed, as long as leaves the page
 * time to be drawn.
 */
const TURN = { idle: 8, soon: 40 } as const;

export class Ahead {
    private arr: Arrangement | null = null;
    private hear: Hear = null;
    /** The piece's mixer, or what is making it; and the mix of what is heard, or what is making that. */
    private making: Generator<Mixing, Mixer, void> | null = null;
    private made: Mixer | null = null;
    private adding: Generator<unknown, Mix, void> | null = null;
    private mixed: Mix | null = null;
    /** Whether it cannot be made: a part is on a sound this version has not got. It is said why as it is asked for (mix). */
    private cannot = false;
    /** The sounds there are of the piece, as it is or as it was before the last change. */
    private sounds: Sounds | undefined;
    /** Play, waiting for it; and what is shown meanwhile. */
    private waiting: { readonly go: () => void; readonly shown: (share: number) => void } | null = null;
    /** Which turn was asked for last: one asked for before it is no longer wanted. */
    private turn = 0;

    constructor(private readonly turns: Turns) {}

    /** What there is to work out from here on: this piece, and what is heard of it. With no piece, nothing is kept of the last. */
    want(arr: Arrangement | null, hear: Hear): void {
        if (arr === this.arr && hear === this.hear) return;
        this.turnTo(arr, hear);
        if (arr !== null) this.ask();
    }

    /** Whether it is all worked out, so that `mix` has it at once. */
    get ready(): boolean { return this.mixed !== null || this.cannot; }

    /**
     * `go` is called once, as soon as what is wanted is worked out, whatever has come to be wanted by then; and `shown` as
     * it gets nearer, with how much is done, from 0 to 1.
     */
    whenReady(go: () => void, shown: (share: number) => void): void {
        this.waiting = { go, shown };
        this.ask();
    }

    /** Nobody is waiting for it any more. */
    forget(): void { this.waiting = null; }

    /** The piece as it is heard, the rest of it worked out now. A part on a sound this version has not got is a PartError. */
    mix(arr: Arrangement, hear: Hear): Mix {
        this.turnTo(arr, hear);
        while (this.mixed === null) this.step();
        return this.mixed;
    }

    /** What mixes the piece, the rest of it worked out now. */
    mixer(arr: Arrangement): Mixer {
        this.turnTo(arr, this.hear);
        while (this.made === null) this.step();
        return this.made;
    }

    private turnTo(arr: Arrangement | null, hear: Hear): void {
        if (arr !== this.arr) {
            this.making = this.made = null;
            if (arr === null) this.sounds = undefined;
        } else if (hear === this.hear) return;
        this.adding = this.mixed = null;
        this.cannot = false;
        this.arr = arr;
        this.hear = hear;
    }

    /** One step of what is left: of the piece's mixer first, and then of the mix. */
    private step(): void {
        try {
            if (this.made === null) {
                const step = (this.making ??= mixing(this.arr!, this.sounds)).next();
                this.sounds = step.value.sounds;
                if (step.done === true) { this.made = step.value; this.making = null; } else this.waiting?.shown(step.value.share);
            } else {
                const step = (this.adding ??= this.made.adding(this.hear)).next();
                if (step.done === true) { this.mixed = step.value; this.adding = null; }
            }
        } catch (e) {
            // What has thrown is over with: asked again, it is begun again, and throws again.
            this.making = this.adding = null;
            throw e;
        }
    }

    private ask(): void {
        const turn = ++this.turn;
        (this.waiting === null ? this.turns.idle : this.turns.soon)(() => { if (turn === this.turn) this.go(); });
    }

    private go(): void {
        if (this.arr === null) return;
        const until = this.turns.now() + (this.waiting === null ? TURN.idle : TURN.soon);
        try {
            while (!this.ready && this.turns.now() < until) this.step();
        } catch {
            this.cannot = true;
        }
        if (!this.ready) { this.ask(); return; }
        const was = this.waiting;
        this.waiting = null;
        was?.go();
    }
}
