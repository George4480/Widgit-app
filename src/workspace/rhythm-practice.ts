// A read-only Rhythm view over Notation. It owns no editor, route, project or saved audio.
import { Player, type Cue } from '../exercises/player';
import { phraseTrack, SAMPLE_RATE } from '../exercises/sound';
import { beatCellsOf, type BeatKind } from '../music/beat-cells';
import { parseRhythm, schedule, type RhythmDefinition } from '../music/rhythm';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

/** How each kind of beat is named in the view. */
const KIND_LABEL: Record<BeatKind, string> = { strike: 'Strike', hold: 'Hold', rest: 'Rest' };

/** The view opened, or why it was not: what the tune has that the view cannot show, in musical words. */
export type PractiseShown = { ok: true } | { ok: false; message: string };

export function rhythmPractice(dialog: HTMLDialogElement) {
    const title = dialog.querySelector<HTMLElement>('#rhythm-practice-title')!;
    const summary = dialog.querySelector<HTMLElement>('#rhythm-practice-summary')!;
    const bars = dialog.querySelector<HTMLElement>('#rhythm-practice-bars')!;
    const status = dialog.querySelector<HTMLElement>('#rhythm-practice-status')!;
    const play = dialog.querySelector<HTMLButtonElement>('#rhythm-practice-play')!;
    const back = dialog.querySelector<HTMLButtonElement>('#rhythm-practice-back')!;
    const player = new Player();
    let active: HTMLElement | undefined;
    let run: (() => void) | undefined;
    let playing = false;

    const stop = (message = '') => {
        player.stop();
        active?.removeAttribute('aria-current');
        active = undefined;
        status.textContent = message;
        playing = false;
        play.textContent = 'Play rhythm';
    };

    // The view stands over the stave as a page of its own would, so the browser's Back (a phone's back gesture too)
    // closes it and leaves the tune where it was, rather than leaving Notation and the unsaved tune. Opening it adds one
    // history entry, at the same address and holding nothing of the tune; Back takes that entry away, and every other
    // way of closing steps back over it, so the history is as it was. `entry`: the view's entry is the one the browser is
    // on. `stepping`: a step back of the view's own is still to land; a view opened again before it lands waits for it
    // before adding its entry, so the late step cannot close the new view.
    let entry = false;
    let stepping = false;
    const addEntry = () => { history.pushState({ rhythmPractice: true }, ''); entry = true; };

    /** Close the view and stop its sound. `stepBack`: take its history entry away (not when Back already has, or the page is going). */
    const close = (stepBack = true) => {
        stop();
        run = undefined;
        bars.replaceChildren();
        if (dialog.open) dialog.close();
        if (entry && stepBack) { stepping = true; history.back(); }
        entry = false;
    };
    window.addEventListener('popstate', () => {
        if (stepping) {
            stepping = false;
            if (dialog.open && !entry) addEntry();
            return;
        }
        entry = false;
        if (dialog.open) close(false);
    });
    back.onclick = () => close();
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    window.addEventListener('pagehide', () => close(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) stop(); });
    play.onclick = () => { if (playing) stop('Playback stopped.'); else if (dialog.open) run?.(); };

    return {
        close: () => close(),
        /** Show `input`, a tune's rhythm, with the beat clicks on or off to begin with; nothing sounds until Play. */
        open(input: RhythmDefinition, pulse: boolean): PractiseShown {
            const def = parseRhythm(input);
            // Each beat struck, held or resting, from the rhythm's own spans; what the view cannot show is said, not guessed.
            const shown = beatCellsOf(def);
            if (shown.ok === false) return { ok: false, message: shown.problem };
            const timing = schedule(def);
            const cells: HTMLElement[] = [];
            const content = document.createDocumentFragment();
            for (const { bar: n, cells: beats } of shown.bars) {
                const bar = element('div');
                bar.className = 'practice-bar';
                const heading = element('h3', `Bar ${n}`);
                const list = element('ol');
                list.setAttribute('aria-label', heading.textContent!);
                for (const { beat, kind } of beats) {
                    const cell = element('li');
                    cell.dataset.kind = kind;
                    cell.append(element('span', `Beat ${beat}`), element('strong', KIND_LABEL[kind]));
                    cells.push(cell);
                    list.append(cell);
                }
                bar.append(heading, list);
                content.append(bar);
            }

            stop();
            summary.textContent = `${def.beatsPerBar}/4 · ${def.tempo} beats per minute · ${def.countIn ? `${def.countIn}-beat count-in` : 'No count-in'} · ${pulse ? 'Pulse on' : 'Pulse off after count-in'}`;
            bars.replaceChildren(content);
            run = () => {
                // Rhythm's own sounds, timed by the tune: its count-in, and each note hummed for as long as it lasts.
                const { samples } = phraseTrack(def, { beat: pulse });
                const seconds = samples.length / SAMPLE_RATE;
                const cues: Cue[] = timing.clicks.map(({ beat, at }) => ({ at, run: () => {
                    active?.removeAttribute('aria-current');
                    active = cells[beat - def.countIn];
                    active?.setAttribute('aria-current', 'step');
                    if (beat === def.countIn) status.textContent = 'Playing rhythm.';
                } }));
                cues.push({ at: seconds, run: () => stop('Rhythm finished.') });
                playing = true;
                play.textContent = 'Stop rhythm';
                status.textContent = def.countIn ? 'Count-in.' : 'Playing rhythm.';
                void player.play(samples, cues);
            };
            dialog.showModal();
            if (!stepping) addEntry();
            title.focus();
            return { ok: true };
        },
    };
}
