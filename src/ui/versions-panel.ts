// The Reduced vocal version, on the Result view: a button on the line about the two tracks, and a panel to make the
// version, choose how loud its singing is, hear it, and download its video. A fourth tile beside the Full and Backing
// videos' would not fit the bar: in a short window the bar took a second row and left the picture a thumbnail.
//
// The page owns the project; this module owns only what is on the screen. It is handed a host (index.tsx) that says
// what the project holds and whether its two tracks may be mixed, takes up a change as one undo step, decodes the two
// tracks for listening, and makes the video. Nothing here changes a project except through `host.accept`.
//
// A version exists only once the teacher has made one: until "Make a Reduced vocal" is pressed there is no level, and
// nothing about one is kept. After that each change of the level is the version's own, and one step of Undo.
//
// What is heard here is what the video will have: the same two gains on the same two tracks, the backing track read
// at the same place (src/audio/versions.ts).

import { correctedTrack, type Correction } from '../audio/align-apply';
import { clock } from '../audio/align-words';
import { VOICE_CHOICE, panelWords, percent, type Reduced } from '../audio/versions';
import type { ModelVersions } from '../project';
import { quarterLevels } from './align-panel';

/** How long the listening loop is, in seconds. */
export const HEAR_SECONDS = 8;

export interface VersionsView {
    /** Whether the open project has a full and a backing track of the teacher's own: a Reduced vocal is the two mixed. */
    applies: boolean;
    /** What the project holds. */
    held: ModelVersions | null;
    /** Whether a Reduced vocal may be made of the two tracks held, and why not. */
    reduced: Reduced;
    /** How long the song is, in seconds, as far as the page knows: where the listening loop may be placed. */
    songSec: number;
    /** Where the preview is, in seconds: the listening loop begins there. */
    previewSec: number;
}

export interface VersionsHost {
    view(): VersionsView;
    /** Take up the versions the project holds, or none, as one undo step. */
    accept(next: ModelVersions | null): void;
    /** The two tracks, decoded for listening in the given context. */
    decode(ctx: BaseAudioContext): Promise<{ full: AudioBuffer; backing: AudioBuffer }>;
    /** Make the Reduced vocal's video. */
    exportVideo(): void;
    /** Stop the preview: two sounds at once tell nobody anything. */
    quiet(): void;
}

/** What the listening loop is doing, for the page's tests. */
export interface HearState {
    playing: boolean;
    /** Where the slider puts the loop, and where the loop now playing was cut from (null while none is). */
    fromSec: number;
    playedFrom: number | null;
    seconds: number;
    /** The level the loop is playing at. */
    voice: number;
    gains: { full: number; backing: number };
    /** Where the backing track's eight seconds were read. */
    place: Correction;
    /** The loudness of each quarter second of the two loops, so a test can tell which eight seconds they are. */
    levels: { full: number[]; backing: number[] } | null;
    /** The player's clock: it moves only while sound is running. */
    clock: number;
    /** How many of the two loops have run out since Hear was pressed: none, while it goes round. */
    ended: number;
    /** How many players this panel has open: one while it has sound to give, none once it is shut. */
    players: number;
}

export interface VersionsPanel {
    /** Show what the host now says, if the panel is open. */
    show(): void;
    /** Shut the panel and stop its sound, as when the project or the view changes. */
    close(): void;
    isOpen(): boolean;
    hear(): HearState;
}

const NOWHERE: Correction = { offsetSec: 0, driftPpm: 0 };

export function setupVersionsPanel(host: VersionsHost, root: Document): VersionsPanel {
    const el = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
    const btnOpen = el<HTMLButtonElement>('btn-versions-open');
    const dialog = el<HTMLDialogElement>('versions-panel');
    const state = el('versions-state'), caution = el('versions-caution');
    const level = el<HTMLFieldSetElement>('versions-level');
    const voice = el<HTMLInputElement>('versions-voice'), voiceValue = el('versions-voice-value');
    const from = el<HTMLInputElement>('versions-from'), fromValue = el('versions-from-value');
    const btnHear = el<HTMLButtonElement>('btn-versions-hear'), hearNote = el('versions-hear-note');
    const btnMake = el<HTMLButtonElement>('btn-versions-make'), btnRemove = el<HTMLButtonElement>('btn-versions-remove');
    const btnVideo = el<HTMLButtonElement>('download-reduced'), btnClose = el<HTMLButtonElement>('btn-versions-close');

    /**
     * The level in hand, as a share: what the loop plays, and what is taken up when the slider is let go. It is the
     * project's own level until the slider is moved, so a level between the slider's steps (from a file written
     * elsewhere) is heard and kept as it is.
     */
    let working: number = VOICE_CHOICE.start;
    const fromSec = (): number => Number(from.value) || 0;

    // ---- the listening loop -------------------------------------------------------------------------------------
    let player: AudioContext | null = null;
    let players = 0;
    let tracks: { full: AudioBuffer; backing: AudioBuffer } | null = null;
    let decoding: Promise<{ full: AudioBuffer; backing: AudioBuffer }> | null = null;
    let sources: AudioBufferSourceNode[] = [];
    let gains: { full: GainNode; backing: GainNode } | null = null;
    let playing = false;
    let made: Correction = NOWHERE;
    let playedFrom: number | null = null;
    let levels: HearState['levels'] = null;
    let ended = 0;
    /** Each start of the loop counts, so one still getting its tracks ready when another begins does not play over it. */
    let turn = 0;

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
        playedFrom = null;
        btnHear.textContent = 'Hear it';
        btnHear.setAttribute('aria-pressed', 'false');
    }

    /** Let go of the player and the decoded tracks: two long recordings are not kept once the panel is shut. */
    function releaseSound() {
        stopLoop();
        tracks = null;
        decoding = null;
        gains = null;
        levels = null;
        const p = player;
        player = null;
        if (p) void p.close().then(() => { players--; }, () => undefined);
    }

    /** The two gains of the sum, for the level the slider is at: set outright, so what is heard is what the slider says. */
    function setGains() {
        const reduced = host.view().reduced;
        if (!gains || !reduced.ok) return;
        gains.full.gain.value = working;
        gains.backing.gain.value = (1 - working) * reduced.gain;
    }

    /** Eight seconds of one track from a place, as a buffer of its own; the backing track is read where the mix reads it. */
    function slice(ctx: AudioContext, track: AudioBuffer, at: number, where: Correction): AudioBuffer {
        const rate = track.sampleRate, count = Math.round(HEAR_SECONDS * rate), first = Math.round(at * rate);
        const channels = Array.from({ length: track.numberOfChannels }, (_, ch) => track.getChannelData(ch));
        const part = correctedTrack(channels, rate, where, first, count);
        const out = ctx.createBuffer(track.numberOfChannels, count, rate);
        part.forEach((data, ch) => out.copyToChannel(data, ch));
        return out;
    }

    async function startLoop() {
        const reduced = host.view().reduced;
        if (!reduced.ok) return;
        const mine = ++turn;
        stopSound();
        host.quiet();
        playing = true;
        btnHear.textContent = 'Stop';
        btnHear.setAttribute('aria-pressed', 'true');
        hearNote.textContent = tracks ? '' : 'Getting the two tracks ready…';
        try {
            if (!player) {
                player = new AudioContext();
                players++;
            }
            const ctx = player;
            if (ctx.state === 'suspended') await ctx.resume();
            if (!tracks) {
                decoding ??= host.decode(ctx);
                tracks = await decoding;
            }
            if (mine !== turn) return;
            hearNote.textContent = '';
            const at = fromSec();
            made = { ...reduced.place };
            const full = slice(ctx, tracks.full, at, NOWHERE), backing = slice(ctx, tracks.backing, at, made);
            levels = { full: quarterLevels(full.getChannelData(0), full.sampleRate), backing: quarterLevels(backing.getChannelData(0), backing.sampleRate) };
            playedFrom = at;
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
                // One that is stopped (Stop, another place, the panel shut) is not one that ran out.
                s.addEventListener('ended', () => { if (sources.includes(s)) ended++; });
                s.start(when);
                return s;
            });
        } catch (e) {
            if (mine !== turn) return;
            console.warn('Could not play the Reduced vocal:', e);
            stopLoop();
            hearNote.textContent = 'The two tracks could not be played here.';
        }
    }

    // ---- what the panel shows -----------------------------------------------------------------------------------
    function showFrom() {
        const at = fromSec();
        fromValue.textContent = `${clock(at)} to ${clock(at + HEAR_SECONDS)}`;
    }

    function showVoice() {
        voiceValue.textContent = `${percent(working)}%`;
        voice.setAttribute('aria-valuetext', `${percent(working)} percent of its level`);
    }

    function showPanel() {
        const v = host.view();
        const held = v.held ? v.held.reducedVocal.voice : null;
        const words = panelWords(held, v.reduced);
        state.textContent = words.state;
        state.classList.toggle('align-bad', !v.reduced.ok);
        caution.textContent = words.caution;
        caution.hidden = !words.caution;
        const can = v.reduced.ok;
        // The level, and hearing it, once there is a version and its two tracks may be mixed.
        level.hidden = held === null || !can;
        // Not under a hand that is moving it.
        if (held !== null && root.activeElement !== voice) {
            working = held;
            voice.value = String(percent(held));
        }
        showVoice();
        showFrom();
        btnMake.hidden = held !== null;
        btnMake.disabled = !can;
        btnRemove.hidden = held === null;
        btnVideo.hidden = held === null;
        btnVideo.disabled = !can;
        if (level.hidden && playing) stopLoop();
    }

    function open() {
        const v = host.view();
        if (!v.applies || dialog.open) return;
        // The loop may begin anywhere that leaves it its eight seconds; it begins where the preview is.
        const last = Math.max(0, Math.floor(v.songSec - HEAR_SECONDS));
        from.max = String(last);
        from.value = String(Math.min(last, Math.max(0, Math.floor(v.previewSec))));
        from.disabled = last === 0;
        hearNote.textContent = '';
        showPanel();
        dialog.showModal();
    }

    function close() {
        releaseSound();
        if (dialog.open) dialog.close();
    }

    /** The versions the project should hold for a level, as a record of its own. */
    const record = (v: number): ModelVersions => ({ reducedVocal: { voice: v } });

    btnOpen.addEventListener('click', open);
    btnClose.addEventListener('click', close);
    // Escape, or anything else that shuts a dialog: its sound stops with it.
    dialog.addEventListener('close', releaseSound);

    btnMake.addEventListener('click', () => {
        const v = host.view();
        if (v.held || !v.reduced.ok) return;
        working = VOICE_CHOICE.start;
        voice.value = String(percent(working));
        host.accept(record(working));
        showPanel();
        voice.focus();
    });

    btnRemove.addEventListener('click', () => {
        if (!host.view().held) return;
        host.accept(null);
        showPanel();   // with no version there is no level to hear: the loop stops there
        btnMake.focus();
    });

    // While the slider moves, the loop follows it; the version changes when it is let go.
    voice.addEventListener('input', () => {
        working = Number(voice.value) / 100;
        showVoice();
        setGains();
    });
    voice.addEventListener('change', () => {
        const v = host.view();
        if (!v.held || !v.reduced.ok || !(working >= VOICE_CHOICE.min && working <= VOICE_CHOICE.max)) { showPanel(); return; }
        host.accept(record(working));   // the same level again is no new step: Undo keeps no step that changes nothing
        showPanel();
    });

    from.addEventListener('input', () => {
        showFrom();
        if (playing) void startLoop();
    });

    btnHear.addEventListener('click', () => {
        if (playing) stopLoop();
        else void startLoop();
    });

    btnVideo.addEventListener('click', () => {
        const v = host.view();
        if (!v.held || !v.reduced.ok) return;
        // Shut first: the export's own overlay takes the screen. The browser gives the focus back to what the panel was
        // opened from as it shuts, which is where the export then leaves it.
        close();
        host.exportVideo();
    });

    return {
        // The button is on the line about the two tracks, which is shown only for a project that has both.
        show() {
            if (dialog.open) showPanel();
        },
        close,
        isOpen: () => dialog.open,
        hear: () => ({
            playing,
            fromSec: fromSec(),
            playedFrom,
            seconds: HEAR_SECONDS,
            voice: working,
            gains: { full: gains ? gains.full.gain.value : 0, backing: gains ? gains.backing.gain.value : 0 },
            place: { ...made },
            levels,
            clock: player ? player.currentTime : 0,
            ended,
            players,
        }),
    };
}
