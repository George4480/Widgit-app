// A rhythm's beats as a class counts them, bar by bar: each beat a note struck on it, the hold of a note struck before
// it (over a barline too), or a rest. Pure: the practise view (src/workspace/rhythm-practice.ts) draws these, from the
// rhythm's own spans and onsets, not from cards. What it cannot show it says, in musical terms, rather than guessing.

import type { RhythmDefinition } from './rhythm';

/** A beat with a note struck on it, a beat a note struck before it is held through, or a beat of rest. */
export type BeatKind = 'strike' | 'hold' | 'rest';

export interface BeatCell {
    /** The bar and the beat in it, both counted from 1, as a class counts them. */
    readonly bar: number;
    readonly beat: number;
    readonly kind: BeatKind;
    /** The event the beat belongs to: a held beat names the note struck before it. */
    readonly event: string;
    /** For a held beat, the bar and beat where its note was struck. */
    readonly from?: { readonly bar: number; readonly beat: number };
}

export interface BeatBar {
    readonly bar: number;
    /** A tune's last bar can be short: it ends where the tune does. */
    readonly cells: readonly BeatCell[];
}

export type BeatCells =
    | { readonly ok: true; readonly bars: readonly BeatBar[]; readonly beats: number }
    | { readonly ok: false; readonly problem: string };

/** The bars the view shows: 2, 3 or 4 beats, the times the stave writes (2/4, 3/4 and 4/4). */
export const BEATS_IN_A_BAR: readonly number[] = [2, 3, 4];

/** The beats of `def`, bar by bar, or why they cannot be shown. `def` is read, never changed. */
export function beatCellsOf(def: RhythmDefinition): BeatCells {
    const perBar = def.beatsPerBar;
    if (!BEATS_IN_A_BAR.includes(perBar)) {
        return { ok: false, problem: `This view shows bars of 2, 3 or 4 beats, and this tune has ${perBar} beats in a bar.` };
    }
    if (!def.events.some((e) => e.onsets.length > 0)) return { ok: false, problem: 'This tune has no notes yet, so it has no rhythm to practise.' };
    const place = (beats: number) => ({ bar: Math.floor(beats / perBar) + 1, beat: (beats % perBar) + 1 });
    const cells: BeatCell[] = [];
    let start = 0;
    for (const e of def.events) {
        const struck = e.onsets.map(([n, d]) => n / d);
        const within = struck.find((b) => !Number.isInteger(b));
        if (within !== undefined) {
            const { bar, beat } = place(start + Math.floor(within));
            return { ok: false, problem: `Bar ${bar}, beat ${beat} has a sound part of the way through the beat. This view shows whole beats only.` };
        }
        // A beat is held only after a note is struck in its event: silence before the event's first sound is a rest.
        let from: { bar: number; beat: number } | undefined;
        for (let b = 0; b < e.beats; b++) {
            const at = place(start + b);
            if (struck.includes(b)) from = at;
            const kind: BeatKind = struck.includes(b) ? 'strike' : from ? 'hold' : 'rest';
            cells.push({ ...at, kind, event: e.id, ...(kind === 'hold' ? { from } : {}) });
        }
        start += e.beats;
    }
    const bars: BeatBar[] = [];
    for (const cell of cells) {
        if (bars.length < cell.bar) bars.push({ bar: cell.bar, cells: [] });
        (bars[cell.bar - 1].cells as BeatCell[]).push(cell);
    }
    return { ok: true, bars, beats: start };
}
