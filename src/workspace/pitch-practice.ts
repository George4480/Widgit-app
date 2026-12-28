// Practise the pitch: a read-only view of a tune's pitches, without its rhythm, over Notation's stave. Each note that
// sounds is shown once, in order: its bell (the scale point it is in the tune's key, do being scale point 1 in any key),
// its pitch as it is written under the note, and its place, higher on the view the higher it is on the stave
// (src/teach/pitch-row.ts). Play sounds each at its own pitch, in the tune's own pitched sound and never an unpitched
// one, for one beat each (pitchRow in src/exercises/sound.ts), lighting each as it is heard; Play do sounds the key's do.
// The rests and the notes' lengths are the tune's rhythm, hidden here as its pitches are in Practise the rhythm.
//
// It owns no editor, route, project or saved audio: it reads the tune it is given and writes nothing back, so the tune,
// its cursor and its undo are as they were. How it opens, closes and keeps the keys is practice-view.ts.
import { Player, type Cue } from '../exercises/player';
import { pitchRow, SAMPLE_RATE } from '../exercises/sound';
import { parsePitch, type PitchDefinition } from '../music/pitch';
import { tuneOf } from '../notation/stave-board';
import { moveWords, pitchRowOf } from '../teach/pitch-row';
import { DEFAULT_PITCH_SOUND, pitchSoundFor } from '../teach/pitch-sounds';
import { CARD_FILES } from './card-art';
import { noteSvg } from './note-svg';
import { practiceView, showFact, showPlay, type Band } from './practice-view';
import type { PractiseShown } from './rhythm-practice';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

export function pitchPractice(dialog: HTMLDialogElement) {
    // The way on show: a press on it does nothing, so a held key does nothing.
    const from = dialog.querySelector<HTMLElement>('#pitch-practice-as-pitch')!;
    const summary = dialog.querySelector<HTMLElement>('#pitch-practice-summary')!;
    const facts = dialog.querySelector<HTMLElement>('#pitch-practice-facts')!;
    const list = dialog.querySelector<HTMLElement>('#pitch-practice-notes')!;
    const status = dialog.querySelector<HTMLElement>('#pitch-practice-status')!;
    const play = dialog.querySelector<HTMLButtonElement>('#pitch-practice-play')!;
    const playDo = dialog.querySelector<HTMLButtonElement>('#pitch-practice-do')!;
    const back = dialog.querySelector<HTMLButtonElement>('#pitch-practice-back')!;
    // How long each pitch sounds, for the eye: a crotchet, as the tune's own are drawn, and "each".
    const crotchet = noteSvg(1);
    crotchet.classList.add('pi');
    facts.querySelector('[data-fact="each"]')!.prepend(crotchet);
    const player = new Player();
    let active: HTMLElement | undefined;
    let run: (() => void) | undefined;
    let soundDo: (() => void) | undefined;
    let playing = false;
    /** When Play last came to be Stop: a press made before that was made on Play, and stops nothing. */
    let since = 0;

    const stop = (message = '') => {
        player.stop();
        active?.removeAttribute('aria-current');
        active = undefined;
        status.textContent = message;
        playing = false;
        showPlay(play, false, 'pitches');
    };

    // The view on its own history entry, closed by the browser's Back, with the keys its own (practice-view.ts).
    const view = practiceView(dialog, { mark: 'pitchPractice', from, back, stop: () => stop(), clear: () => { run = undefined; soundDo = undefined; list.replaceChildren(); } });
    play.onclick = (event) => { if (!playing) run?.(); else if (event.timeStamp > since) stop('Playback stopped.'); };
    playDo.onclick = () => soundDo?.();

    return {
        close: () => view.close(),
        /**
         * Show the pitches of `input`, a tune's music as its board keeps it, to be sounded as `soundId` says (a pitched
         * sound's id; a bell for one the app does not have). Nothing sounds until Play.
         */
        open(input: PitchDefinition, soundId: string): PractiseShown {
            const def = parsePitch(input);
            // The stave's own reading of the music: the lines and spaces, and the key the pitches are written in.
            const tune = tuneOf(def);
            if (!tune) return { ok: false, message: 'This tune cannot be written on the stave here, so its pitches cannot be shown.' };
            const row = pitchRowOf(tune);
            if (row.notes.length === 0) return { ok: false, message: 'Write a note on the stave first.' };
            const sound = pitchSoundFor(soundId) ?? pitchSoundFor(DEFAULT_PITCH_SOUND)!;
            const gap = 60 / def.tempo;

            const cells = row.notes.map((n) => {
                const cell = element('li');
                // Where it is on the stave, for its place on the view: the higher the line or space, the higher the bell.
                cell.style.setProperty('--step', String(n.step));
                cell.dataset.bell = n.bell;
                // The bell is named by its picture, whose word is the scale point's; a picture that will not load leaves the name.
                const picture = element('img');
                picture.alt = n.solfa;
                picture.draggable = false;
                if (Object.hasOwn(CARD_FILES, n.bell)) picture.src = CARD_FILES[n.bell].url;
                // The pitch as it is written, for the eye; as it is said, with how far it is from the pitch before, for a reader.
                const written = element('span', n.written);
                written.className = 'practice-pitch';
                written.setAttribute('aria-hidden', 'true');
                const said = element('span', `${n.spoken}, ${moveWords(n.move)}`);
                said.className = 'vh';
                cell.append(picture, written, said);
                return cell;
            });

            stop();
            const count = row.notes.length;
            summary.textContent = `${count} note${count === 1 ? '' : 's'}, with do on ${row.do.spoken}. One beat each, at ${def.tempo} beats a minute, with no rests.`;
            showFact(facts, 'tempo', def.tempo, `${def.tempo} beats a minute`);
            // Do's bell, and the pitch it is on in this key.
            playDo.querySelector('span')!.textContent = `Do: ${row.do.written}`;
            playDo.setAttribute('aria-label', `Play do: ${row.do.spoken}`);
            playDo.title = `Play do: ${row.do.written}`;
            // The row is as tall as the tune is wide in pitch: from its lowest line or space to its highest.
            const steps = row.notes.map((n) => n.step);
            list.style.setProperty('--low', String(Math.min(...steps)));
            list.style.setProperty('--top', String(Math.max(...steps)));
            list.replaceChildren(...cells);
            run = () => {
                // Each note at its own pitch, in the tune's own sound, one beat each.
                const track = pitchRow(row.notes.map((n) => n.midi), gap, sound.voice);
                const seconds = track.samples.length / SAMPLE_RATE;
                const light = (cell: HTMLElement | undefined) => {
                    active?.removeAttribute('aria-current');
                    active = cell;
                    active?.setAttribute('aria-current', 'step');
                };
                // The line a note is on, and the one after it, are kept in sight. (A note stands as high in its line as it does
                // on the stave, and its margins are the rest of the line.) The note under it is the next that is no further on.
                const lineOf = (cell: HTMLElement): Band => {
                    const at = cell.getBoundingClientRect(), style = getComputedStyle(cell);
                    return { top: at.top - parseFloat(style.marginTop), bottom: at.bottom + parseFloat(style.marginBottom) };
                };
                const follow = (i: number, start: boolean) => {
                    const cell = cells[i], under = cells.slice(i + 1).find((c) => c.offsetLeft <= cell.offsetLeft);
                    view.follow(lineOf(cell), lineOf(under ?? cells[cells.length - 1]), start);
                };
                const cues: Cue[] = track.starts.map((at, i) => ({ at, run: () => { light(cells[i]); follow(i, false); } }));
                // The last pitch goes out as its beat ends; the sound's tail dies away before it is finished.
                cues.push({ at: track.end, run: () => light(undefined) });
                cues.push({ at: seconds, run: () => stop('Pitches finished.') });
                playing = true;
                showPlay(play, true, 'pitches');
                status.textContent = 'Playing the pitches.';
                follow(0, true);
                void player.play(track.samples, cues);
                since = performance.now();
            };
            soundDo = () => {
                // One sound at a time: do takes the place of the pitches, if they are playing.
                stop(`Do is ${row.do.spoken}.`);
                void player.play(pitchRow([row.do.midi], gap, sound.voice).samples, []);
            };
            view.show();
            return { ok: true };
        },
    };
}
