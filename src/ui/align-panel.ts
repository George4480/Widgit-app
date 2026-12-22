// The backing track against the full track, on the Result view: one line that says what the check found and what the
// Backing video does about it, and a panel to set the correction by ear.
//
// The page owns the project; this module owns only what is on the screen. It is handed a host (index.tsx) that says
// what the check found and what the project holds, takes up a correction as one undo step, and decodes the two tracks
// for listening. Nothing here changes a project except through `host.accept`.
//
// The panel works on a copy. Nudging and typing change the working correction, which is what the listening loop plays;
// the Backing video changes only when the teacher presses "Use this in the Backing video" (or ticks that they have
// listened), and each such press is one step of Undo.

import { adviceFor, type AlignmentCheck } from '../audio/align';
import { correctedTrack, type Correction } from '../audio/align-apply';
import { autoCorrection, clock, correctionWords, exactMs, rangeWords, resultWords, stripWords, sureWords } from '../audio/align-words';
import { ALIGNMENT_LIMITS, type ModelAlignment } from '../project';

/** How long the listening loop is, in seconds (docs/plan.md, "Manual correction"). */
export const LOOP_SECONDS = 4;

export type Hear = 'both' | 'full' | 'backing';

export interface AlignView {
    /** Whether the open project has two tracks of the teacher's own to compare. */
    applies: boolean;
    phase: 'none' | 'checking' | 'done' | 'failed';
    check: AlignmentCheck | null;
    /** The two tracks the check is of, by content. */
    hashes: { full: string; backing: string } | null;
    /** The correction the project holds for these two tracks. */
    held: ModelAlignment | null;
    /** The check applied it by itself, to a project just made. */
    auto: boolean;
}

export interface AlignHost {
    view(): AlignView;
    /** Take up a correction, or none, as one undo step. */
    accept(next: ModelAlignment | null): void;
    /** The two tracks, decoded for listening in the given context. */
    decode(ctx: BaseAudioContext): Promise<{ full: AudioBuffer; backing: AudioBuffer }>;
}

/** What the listening loop is doing, for the page's tests. */
export interface LoopState {
    playing: boolean;
    fromSec: number;
    seconds: number;
    hear: Hear;
    gains: { full: number; backing: number };
    /** The correction the backing track's four seconds were made with. */
    correction: Correction;
    /** The loudness of each quarter second of the two loops, so a test can tell which four seconds they are. */
    levels: { full: number[]; backing: number[] } | null;
    /** The player's clock: it moves only while sound is running. */
    clock: number;
    /** How many of the two loops have run out since Play was pressed: none, while it goes round. */
    ended: number;
}

export interface AlignPanel {
    /** Show what the host now says: the line, and the panel if it is open. */
    show(): void;
    /** Shut the panel and stop its sound, as when the project or the view changes. */
    close(): void;
    isOpen(): boolean;
    working(): Correction;
    loop(): LoopState;
}

const GAINS: Record<Hear, { full: number; backing: number }> = {
    both: { full: 0.5, backing: 0.5 },
    full: { full: 1, backing: 0 },
    backing: { full: 0, backing: 1 },
};

const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const same = (a: Correction | null, b: Correction | null): boolean =>
    (a?.offsetSec ?? 0) === (b?.offsetSec ?? 0) && (a?.driftPpm ?? 0) === (b?.driftPpm ?? 0);

/** A place the loop can start, which may be on a half second: "0:12", "0:12.5". */
const place = (sec: number): string => (Number.isInteger(sec) ? clock(sec) : `${clock(Math.floor(sec))}.5`);

/** The loudness of each quarter second of some samples. */
export function quarterLevels(samples: Float32Array, rate: number): number[] {
    const block = Math.round(rate / 4), out: number[] = [];
    for (let from = 0; from + block <= samples.length; from += block) {
        let sum = 0;
        for (let i = from; i < from + block; i++) sum += samples[i] * samples[i];
        out.push(Math.sqrt(sum / block));
    }
    return out;
}

export function setupAlignPanel(host: AlignHost, root: Document): AlignPanel {
    const el = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
    const strip = el('align-strip'), stripText = el('align-strip-text');
    const btnApply = el<HTMLButtonElement>('btn-align-apply'), btnUndo = el<HTMLButtonElement>('btn-align-undo'), btnOpen = el<HTMLButtonElement>('btn-align-open');
    const dialog = el<HTMLDialogElement>('align-panel');
    const result = el('align-result'), sure = el('align-sure'), ranges = el('align-ranges');
    const workingText = el('align-working'), drift = el<HTMLInputElement>('align-drift'), driftNote = el('align-drift-note');
    const btnReset = el<HTMLButtonElement>('btn-align-reset'), btnZero = el<HTMLButtonElement>('btn-align-zero');
    const from = el<HTMLInputElement>('align-from'), fromValue = el('align-from-value');
    const btnPlay = el<HTMLButtonElement>('btn-align-play'), loopNote = el('align-loop-note');
    const checked = el<HTMLInputElement>('align-checked');
    const btnAccept = el<HTMLButtonElement>('btn-align-accept'), btnClose = el<HTMLButtonElement>('btn-align-close');
    const nudges = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-align-nudge]'));
    const hears = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-align-hear]'));

    let working: Correction = { offsetSec: 0, driftPpm: 0 };
    let hear: Hear = 'both';

    // ---- the listening loop -------------------------------------------------------------------------------------
    let player: AudioContext | null = null;
    let tracks: { full: AudioBuffer; backing: AudioBuffer } | null = null;
    let decoding: Promise<{ full: AudioBuffer; backing: AudioBuffer }> | null = null;
    let sources: AudioBufferSourceNode[] = [];
    let gains: { full: GainNode; backing: GainNode } | null = null;
    let playing = false;
    let levels: LoopState['levels'] = null;
    let made: Correction = { offsetSec: 0, driftPpm: 0 };
    let ended = 0;
    /** Each start of the loop counts, so one still getting its tracks ready when another begins does not play over it. */
    let turn = 0;

    const fromSec = (): number => Number(from.value) || 0;

    function stopSound() {
        for (const s of sources) {
            try { s.stop(); } catch { /* not started */ }
            s.disconnect();
        }
        sources = [];
    }

    function stopLoop() {
        turn++;
        stopSound();
        playing = false;
        btnPlay.textContent = 'Play';
        btnPlay.setAttribute('aria-pressed', 'false');
    }

    /** Let go of the player and the decoded tracks: two long recordings are not kept once the panel is shut. */
    function releaseSound() {
        stopLoop();
        tracks = null;
        decoding = null;
        levels = null;
        gains = null;
        const p = player;
        player = null;
        if (p) void p.close().catch(() => undefined);
    }

    function setGains() {
        if (!gains) return;
        // Set outright, so that what is heard is what the buttons say from this moment on.
        gains.full.gain.value = GAINS[hear].full;
        gains.backing.gain.value = GAINS[hear].backing;
    }

    /** Four seconds of one track from a place, as a buffer of its own; `correction` moves the backing track first. */
    function slice(ctx: AudioContext, track: AudioBuffer, at: number, correction: Correction | null): AudioBuffer {
        const rate = track.sampleRate, count = Math.round(LOOP_SECONDS * rate), first = Math.round(at * rate);
        const channels = Array.from({ length: track.numberOfChannels }, (_, ch) => track.getChannelData(ch));
        const part = correctedTrack(channels, rate, correction ?? { offsetSec: 0, driftPpm: 0 }, first, count);
        const out = ctx.createBuffer(track.numberOfChannels, count, rate);
        part.forEach((data, ch) => out.copyToChannel(data, ch));
        return out;
    }

    async function startLoop() {
        const mine = ++turn;
        stopSound();
        playing = true;
        btnPlay.textContent = 'Stop';
        btnPlay.setAttribute('aria-pressed', 'true');
        loopNote.textContent = tracks ? '' : 'Getting the two tracks ready…';
        try {
            if (!player) player = new AudioContext();
            const ctx = player;
            if (ctx.state === 'suspended') await ctx.resume();
            if (!tracks) {
                decoding ??= host.decode(ctx);
                tracks = await decoding;
            }
            if (mine !== turn) return;
            loopNote.textContent = '';
            const at = fromSec();
            made = { ...working };
            const full = slice(ctx, tracks.full, at, null), backing = slice(ctx, tracks.backing, at, made);
            levels = { full: quarterLevels(full.getChannelData(0), full.sampleRate), backing: quarterLevels(backing.getChannelData(0), backing.sampleRate) };
            if (!gains) {
                gains = { full: ctx.createGain(), backing: ctx.createGain() };
                gains.full.connect(ctx.destination);
                gains.backing.connect(ctx.destination);
            }
            setGains();
            // Both from the same moment, so they stay in step for as long as the loop goes round.
            const when = ctx.currentTime + 0.05;
            ended = 0;
            sources = ([[full, gains.full], [backing, gains.backing]] as const).map(([buffer, gain]) => {
                const s = ctx.createBufferSource();
                s.buffer = buffer;
                s.loop = true;
                s.connect(gain);
                // One that is stopped (Stop, a change in hand, the panel shut) is not one that ran out.
                s.addEventListener('ended', () => { if (sources.includes(s)) ended++; });
                s.start(when);
                return s;
            });
        } catch (e) {
            if (mine !== turn) return;
            console.warn('Could not play the two tracks together:', e);
            stopLoop();
            loopNote.textContent = 'The two tracks could not be played here.';
        }
    }

    /** A change to what the loop plays, while it plays: it starts again from the same place with the change made. */
    const replay = () => { if (playing) void startLoop(); };

    // ---- what the panel shows -----------------------------------------------------------------------------------
    const auto = (): Correction | null => {
        const v = host.view();
        return v.check ? autoCorrection(v.check) : null;
    };

    function showWorking() {
        const v = host.view();
        const held: Correction | null = v.held;
        workingText.textContent = working.offsetSec === 0 && working.driftPpm === 0
            ? 'not moved'
            : [
                working.offsetSec === 0 ? '' : `moved ${exactMs(working.offsetSec)} ${working.offsetSec > 0 ? 'earlier' : 'later'}`,
                working.driftPpm === 0 ? '' : correctionWords({ offsetSec: 0, driftPpm: working.driftPpm }),
            ].filter(Boolean).join(' and ');
        if (root.activeElement !== drift) drift.value = String(working.driftPpm);
        const a = auto();
        btnReset.disabled = same(working, a);
        btnReset.textContent = a ? 'Back to what the check found' : 'Back to not moved';
        btnZero.disabled = same(working, null);
        btnZero.hidden = !a;   // with nothing from the check, "back to what the check found" is already "not moved"
        btnAccept.disabled = same(working, held);
        checked.checked = !!v.held?.checked && same(working, held);
    }

    function showHear() {
        for (const b of hears) {
            const on = b.dataset.alignHear === hear;
            b.setAttribute('aria-pressed', String(on));
            b.classList.toggle('active', on);
        }
    }

    function showPanel() {
        const v = host.view();
        const check = v.check;
        result.textContent = v.phase === 'checking' ? 'Checking the backing track against the full track…'
            : check ? resultWords(check) : 'The backing track could not be checked against the full track. You can still set a correction by ear.';
        sure.textContent = check ? sureWords(check) : '';
        sure.hidden = !sure.textContent;
        ranges.replaceChildren(...(check?.ranges ?? []).map((r) => {
            const li = root.createElement('li');
            li.textContent = rangeWords(r);
            return li;
        }));
        ranges.hidden = !check?.ranges.length;
        const last = Math.max(0, Math.floor(((check?.fullSec ?? 0) - LOOP_SECONDS) * 2) / 2);
        from.max = String(last);
        if (fromSec() > last) from.value = String(last);
        fromValue.textContent = `${place(fromSec())} to ${place(fromSec() + LOOP_SECONDS)}`;
        from.setAttribute('aria-valuetext', `from ${place(fromSec())} to ${place(fromSec() + LOOP_SECONDS)}`);
        showHear();
        showWorking();
    }

    function showStrip() {
        const v = host.view();
        strip.hidden = !v.applies || v.phase === 'none';
        if (strip.hidden) return;
        const words = stripWords({ phase: v.phase === 'none' ? 'checking' : v.phase, check: v.check, held: v.held, auto: v.auto });
        if (stripText.textContent !== words) stripText.textContent = words;
        const advice = v.check ? adviceFor(v.check) : 'never';
        btnApply.hidden = !!v.held || v.phase !== 'done' || (advice !== 'apply' && advice !== 'suggest');
        btnUndo.hidden = !(v.held && v.auto);
        btnOpen.disabled = v.phase === 'checking';
    }

    /** The correction a press takes up: the working one, with what the check said of the pair. Nothing to hold is none. */
    function record(c: Correction, isChecked: boolean): ModelAlignment | null {
        const v = host.view();
        if (!v.hashes) return null;
        if (c.offsetSec === 0 && c.driftPpm === 0 && !isChecked) return null;
        return {
            offsetSec: c.offsetSec,
            driftPpm: c.driftPpm,
            levelDb: v.check ? Math.round(v.check.levelDb * 100) / 100 : 0,
            confidence: v.check ? Math.round(v.check.confidence * 1000) / 1000 : 0,
            status: v.check?.status ?? 'incompatible',
            method: same(c, auto()) && !!auto() ? 'auto' : 'manual',
            checked: isChecked,
            checkedHashes: { ...v.hashes },
        };
    }

    function open() {
        const v = host.view();
        if (!v.applies || v.phase === 'checking' || v.phase === 'none') return;
        working = v.held ? { offsetSec: v.held.offsetSec, driftPpm: v.held.driftPpm } : auto() ?? { offsetSec: 0, driftPpm: 0 };
        hear = 'both';
        // Somewhere the two were found to match, so there is something to hear: a quarter of the way in otherwise.
        const firstGood = v.check?.windows.find((w) => w.state === 'ok');
        const start = firstGood ? Math.max(0, firstGood.atSec - LOOP_SECONDS / 2) : (v.check?.fullSec ?? 0) / 4;
        from.max = String(Math.max(0, Math.floor(((v.check?.fullSec ?? 0) - LOOP_SECONDS) * 2) / 2));
        from.value = String(Math.min(Number(from.max), Math.round(start * 2) / 2));
        loopNote.textContent = '';
        drift.removeAttribute('aria-invalid');
        driftNote.hidden = true;
        showPanel();
        if (!dialog.open) dialog.showModal();
    }

    function close() {
        releaseSound();
        if (dialog.open) dialog.close();
    }

    // ---- what the teacher does ----------------------------------------------------------------------------------
    btnOpen.addEventListener('click', open);
    btnClose.addEventListener('click', close);
    dialog.addEventListener('close', releaseSound);   // Escape shuts it too

    btnApply.addEventListener('click', () => {
        const a = auto();
        if (a) { working = a; host.accept(record(a, false)); }
    });
    btnUndo.addEventListener('click', () => host.accept(null));

    for (const b of nudges) {
        b.addEventListener('click', () => {
            const next = round6(working.offsetSec + Number(b.dataset.alignNudge));
            if (Math.abs(next) > ALIGNMENT_LIMITS.offsetSec) return;
            working = { ...working, offsetSec: next };
            showWorking();
            replay();
        });
    }
    drift.addEventListener('input', () => {
        const typed = drift.value.trim() === '' ? 0 : Number(drift.value);
        const ok = Number.isFinite(typed) && Math.abs(typed) <= ALIGNMENT_LIMITS.driftPpm;
        if (ok) drift.removeAttribute('aria-invalid');
        else drift.setAttribute('aria-invalid', 'true');
        driftNote.hidden = ok;
        if (!ok) return;
        working = { ...working, driftPpm: typed };
        showWorking();
        replay();
    });
    drift.addEventListener('blur', () => {
        // What is shown is what is used: a number that was refused goes back to the one in use.
        drift.removeAttribute('aria-invalid');
        driftNote.hidden = true;
        drift.value = String(working.driftPpm);
    });
    btnReset.addEventListener('click', () => {
        working = auto() ?? { offsetSec: 0, driftPpm: 0 };
        showWorking();
        replay();
    });
    btnZero.addEventListener('click', () => {
        working = { offsetSec: 0, driftPpm: 0 };
        showWorking();
        replay();
    });

    from.addEventListener('input', () => { showPanel(); replay(); });
    for (const b of hears) {
        b.addEventListener('click', () => {
            hear = b.dataset.alignHear as Hear;
            showHear();
            setGains();
        });
    }
    btnPlay.addEventListener('click', () => { if (playing) stopLoop(); else void startLoop(); });

    btnAccept.addEventListener('click', () => host.accept(record(working, false)));
    checked.addEventListener('change', () => host.accept(record(working, checked.checked)));

    return {
        show() {
            showStrip();
            const v = host.view();
            if (dialog.open && (!v.applies || v.phase === 'none')) close();
            else if (dialog.open) showPanel();
        },
        close,
        isOpen: () => dialog.open,
        working: () => ({ ...working }),
        loop: () => ({
            playing,
            fromSec: fromSec(),
            seconds: LOOP_SECONDS,
            hear,
            gains: gains ? { full: gains.full.gain.value, backing: gains.backing.gain.value } : { ...GAINS[hear] },
            correction: { ...made },
            levels,
            clock: player?.currentTime ?? 0,
            ended,
        }),
    };
}
