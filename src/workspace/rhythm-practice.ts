// A read-only Rhythm view over Notation. It owns no editor, route, project or saved audio.
import { Player, type Cue } from '../exercises/player';
import { phraseTrack, SAMPLE_RATE } from '../exercises/sound';
import { parseRhythm, schedule, type RhythmDefinition } from '../music/rhythm';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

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
    const close = () => {
        stop();
        run = undefined;
        bars.replaceChildren();
        if (dialog.open) dialog.close();
    };
    back.onclick = close;
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) stop(); });
    play.onclick = () => { if (playing) stop('Playback stopped.'); else if (dialog.open) run?.(); };

    return {
        close,
        open(input: RhythmDefinition, pulse: boolean) {
            const def = parseRhythm(input);
            // This stave view represents one attack at the start of a held note, or silence.
            if (![2, 3, 4].includes(def.beatsPerBar) || def.events.some(({ onsets }) =>
                onsets.length > 1 || (onsets.length === 1 && onsets[0][0] !== 0))) {
                throw new Error('Unsupported stave rhythm.');
            }
            const timing = schedule(def);
            const cells: HTMLElement[] = [];
            const content = document.createDocumentFragment();
            const kinds = timing.events.flatMap((event) => Array.from({ length: event.beats }, (_, beat) =>
                event.onsets.length === 0 ? 'Rest' : beat === 0 ? 'Strike' : 'Hold'));
            for (let start = 0; start < kinds.length; start += def.beatsPerBar) {
                const bar = element('div');
                bar.className = 'practice-bar';
                const heading = element('h3', `Bar ${1 + start / def.beatsPerBar}`);
                const list = element('ol');
                list.setAttribute('aria-label', heading.textContent!);
                kinds.slice(start, start + def.beatsPerBar).forEach((kind, index) => {
                    const cell = element('li');
                    cell.dataset.kind = kind.toLowerCase();
                    cell.append(element('span', `Beat ${index + 1}`), element('strong', kind));
                    cells.push(cell);
                    list.append(cell);
                });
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
            title.focus();
        },
    };
}
