// Practise the rhythm: a read-only view of a tune's rhythm, without its pitches, over Notation's stave. Each beat is shown
// struck, held or resting, bar by bar (src/music/beat-cells.ts), and Play sounds it as Rhythm sounds its cards
// (phraseTrack in src/exercises/sound.ts), lighting each beat as it is heard. It owns no editor, route, project or saved
// audio: it reads the rhythm it is given and writes nothing back, so the tune, its cursor and its undo are as they were.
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
    // The steady beat for this view's playing only: it starts as the tune's Audio setting is, and is never written back.
    const beatSwitch = dialog.querySelector<HTMLInputElement>('#rhythm-practice-beat')!;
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

    /** Close the view and stop its sound. `stepBack`: take its history entry away (not when Back already has). */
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
    // Hiding the page, or leaving it, stops the sound and leaves the view open: a page the browser keeps and shows again
    // comes back to the view on its own history entry, so Back still closes it.
    window.addEventListener('pagehide', () => stop());
    document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) stop(); });
    play.onclick = () => { if (playing) stop('Playback stopped.'); else if (dialog.open) run?.(); };
    beatSwitch.onchange = () => { if (playing) stop('Stopped. Play again to hear the change.'); };

    return {
        close: () => close(),
        /** Show `input`, a tune's rhythm, with the steady beat on or off to begin with; nothing sounds until Play. */
        open(input: RhythmDefinition, steadyBeat: boolean): PractiseShown {
            const def = parseRhythm(input);
            // Each beat struck, held or resting, from the rhythm's own spans; what the view cannot show is said, not guessed.
            const shown = beatCellsOf(def);
            if (shown.ok === false) return { ok: false, message: shown.problem };
            const timing = schedule(def);
            const cells: HTMLElement[] = [];
            const content = document.createDocumentFragment();
            for (const { bar: n, cells: beats } of shown.bars) {
                const bar = element('section');
                bar.className = 'practice-bar';
                // The bar is named once, by its heading, and its list of beats takes that name.
                const heading = element('h3', `Bar ${n}`);
                heading.id = `rhythm-practice-bar-${n}`;
                const list = element('ol');
                list.setAttribute('aria-labelledby', heading.id);
                for (const { beat, kind, from } of beats) {
                    const cell = element('li');
                    cell.dataset.kind = kind;
                    cell.append(element('span', `Beat ${beat}`), element('strong', KIND_LABEL[kind]));
                    // A note held over the barline says where it was struck, so the tie is read as well as seen.
                    if (kind === 'hold' && beat === 1 && from && from.bar !== n) {
                        const tie = element('span', `from bar ${from.bar}`);
                        tie.className = 'practice-from';
                        cell.append(tie);
                    }
                    cells.push(cell);
                    list.append(cell);
                }
                bar.append(heading, list);
                content.append(bar);
            }

            stop();
            const barCount = shown.bars.length;
            summary.textContent = `Your tune's rhythm, without its pitches: ${barCount} bar${barCount === 1 ? '' : 's'} of ${def.beatsPerBar}/4 at ${def.tempo} beats a minute, `
                + (def.countIn ? `after a count-in of ${def.countIn} beat${def.countIn === 1 ? '' : 's'}.` : 'with no count-in.');
            beatSwitch.checked = steadyBeat;
            // Every beat as wide as in a whole bar, so a short last bar is short, not stretched.
            bars.style.setProperty('--beats', String(def.beatsPerBar));
            bars.replaceChildren(content);
            run = () => {
                // Rhythm's own sounds, timed by the tune: its count-in, and each note hummed for as long as it lasts.
                const track = phraseTrack(def, { beat: beatSwitch.checked });
                const seconds = track.samples.length / SAMPLE_RATE;
                const light = (cell: HTMLElement | undefined) => {
                    active?.removeAttribute('aria-current');
                    active = cell;
                    active?.setAttribute('aria-current', 'step');
                };
                const cues: Cue[] = timing.clicks.map(({ beat, at }) => ({ at, run: () => {
                    light(cells[beat - def.countIn]);
                    if (beat === def.countIn) status.textContent = 'Playing rhythm.';
                } }));
                // The last beat goes out as the tune ends; the sound's tail dies away before it is finished.
                cues.push({ at: track.end, run: () => light(undefined) });
                cues.push({ at: seconds, run: () => stop('Rhythm finished.') });
                playing = true;
                play.textContent = 'Stop rhythm';
                status.textContent = def.countIn ? 'Count-in.' : 'Playing rhythm.';
                void player.play(track.samples, cues);
            };
            dialog.showModal();
            if (!stepping) addEntry();
            title.focus();
            return { ok: true };
        },
    };
}
