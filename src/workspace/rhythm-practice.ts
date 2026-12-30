// Practise the rhythm: a read-only view of a tune's rhythm, without its pitches, over Notation's stave. Each beat is shown
// struck, held or resting, bar by bar (src/music/beat-cells.ts), and Play sounds it as Rhythm sounds its cards
// (phraseTrack in src/exercises/sound.ts), lighting each beat as it is heard. The steady beat comes in, or goes, while the
// rhythm sounds: a change of it does not stop what is being played to. It owns no editor, route, project or saved
// audio: it reads the rhythm it is given and writes nothing back, so the tune, its cursor and its undo are as they were.
// How it opens, closes and keeps the keys is practice-view.ts, which Practise the pitch shares.
import { Player, type Cue, type TakeOver } from '../exercises/player';
import { phraseTrack, SAMPLE_RATE } from '../exercises/sound';
import { beatCellsOf, type BeatKind } from '../music/beat-cells';
import { parseRhythm, schedule, type RhythmDefinition } from '../music/rhythm';
import { practiceView, showFact, showPlay } from './practice-view';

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
    // The way on show, the first of the view's controls: a press on it does nothing, so a held key does nothing.
    const from = dialog.querySelector<HTMLElement>('#rhythm-practice-as-rhythm')!;
    const summary = dialog.querySelector<HTMLElement>('#rhythm-practice-summary')!;
    const facts = dialog.querySelector<HTMLElement>('#rhythm-practice-facts')!;
    const countInFact = facts.querySelector<HTMLElement>('[data-fact="count-in"]')!;
    const bars = dialog.querySelector<HTMLElement>('#rhythm-practice-bars')!;
    const status = dialog.querySelector<HTMLElement>('#rhythm-practice-status')!;
    const play = dialog.querySelector<HTMLButtonElement>('#rhythm-practice-play')!;
    const back = dialog.querySelector<HTMLButtonElement>('#rhythm-practice-back')!;
    // The steady beat for this view's playing only: it starts as the tune's Audio setting is, and is never written back.
    const beatSwitch = dialog.querySelector<HTMLInputElement>('#rhythm-practice-beat')!;
    const player = new Player();
    let active: HTMLElement | undefined;
    /** Sound the rhythm, with the steady beat as its switch is: from its start, or on from a place in what is sounding (`over`). */
    let run: ((over: TakeOver | null) => void) | undefined;
    let playing = false;
    /** When Play last came to be Stop: a press made before that was made on Play, and stops nothing. */
    let since = 0;

    const stop = (message = '') => {
        player.stop();
        active?.removeAttribute('aria-current');
        active = undefined;
        status.textContent = message;
        playing = false;
        showPlay(play, false, 'rhythm');
    };

    // The view on its own history entry, closed by the browser's Back, with the keys its own (practice-view.ts).
    const view = practiceView(dialog, { mark: 'rhythmPractice', from, back, stop: () => stop(), clear: () => { run = undefined; bars.replaceChildren(); } });
    play.onclick = (event) => { if (!playing) run?.(null); else if (event.timeStamp > since) stop('Playback stopped.'); };
    beatSwitch.onchange = () => { if (playing) run?.(player.takeOver()); };

    return {
        close: () => view.close(),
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
                    // Its number for the eye, and "Beat 1" for a reader.
                    const number = element('span'), said = element('span', 'Beat ');
                    number.className = 'practice-beat';
                    said.className = 'vh';
                    number.append(said, String(beat));
                    cell.append(number, element('strong', KIND_LABEL[kind]));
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
            const counted = `a count-in of ${def.countIn} beat${def.countIn === 1 ? '' : 's'}`;
            summary.textContent = `${barCount} bar${barCount === 1 ? '' : 's'} of ${def.beatsPerBar}/4 at ${def.tempo} beats a minute, ${def.countIn ? `after ${counted}` : 'with no count-in'}.`;
            showFact(facts, 'tempo', def.tempo, `${def.tempo} beats a minute`);
            showFact(facts, 'count-in', def.countIn || null, `After ${counted}`);
            beatSwitch.checked = steadyBeat;
            // Every beat as wide as in a whole bar, so a short last bar is short, not stretched.
            bars.style.setProperty('--beats', String(def.beatsPerBar));
            bars.replaceChildren(content);
            /**
             * How many of the cues have run, and how far into the rhythm the sound playing now begins, in seconds: a sound
             * that goes on from it has the rest of both, and the next one that goes on, however many there have been.
             */
            let done = 0, into = 0;
            run = (over) => {
                // Rhythm's own sounds, timed by the tune: its count-in, and each note hummed for as long as it lasts.
                const track = phraseTrack(def, { beat: beatSwitch.checked });
                const seconds = track.samples.length / SAMPLE_RATE;
                const light = (cell: HTMLElement | undefined) => {
                    active?.removeAttribute('aria-current');
                    active = cell;
                    active?.setAttribute('aria-current', 'step');
                };
                // The bar a beat is in, and the one after it, are kept in sight.
                const follow = (cell: HTMLElement, start: boolean) => {
                    const bar = cell.closest('section')!;
                    view.follow(bar.getBoundingClientRect(), (bar.nextElementSibling ?? bar).getBoundingClientRect(), start);
                };
                const cues: Cue[] = timing.clicks.map(({ beat, at }) => ({ at, run: () => {
                    // The count-in is lit while it is counted, and then each beat.
                    if (beat < def.countIn) { light(countInFact); return; }
                    const cell = cells[beat - def.countIn];
                    light(cell);
                    follow(cell, false);
                    if (beat === def.countIn) status.textContent = 'Playing rhythm.';
                } }));
                // The last beat goes out as the tune ends; the sound's tail dies away before it is finished.
                cues.push({ at: track.end, run: () => light(undefined) });
                cues.push({ at: seconds, run: () => stop('Rhythm finished.') });
                if (!over) {
                    done = 0;
                    playing = true;
                    showPlay(play, true, 'rhythm');
                    status.textContent = def.countIn ? 'Count-in.' : 'Playing rhythm.';
                    follow(cells[0], true);
                }
                into = over ? Math.min(into + over.at, seconds) : 0;
                const rest = cues.map((cue, i): Cue => ({ at: cue.at - into, run: () => { done = i + 1; cue.run(); } })).slice(done);
                void player.play(track.samples.subarray(Math.min(Math.round(into * SAMPLE_RATE), track.samples.length - 1)), rest, over);
                // (Where the beat came in or went, it was Stop all along.)
                if (!over) since = performance.now();
            };
            view.show();
            return { ok: true };
        },
    };
}
