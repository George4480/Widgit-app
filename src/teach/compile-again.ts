// A board's video made again: opened from a file, which does not hold its two tracks, or with its audio changed on the
// Result view (src/workspace/make-board.ts).
//
// It is played as it was saved. What sounds, and when, is in the music the video was made with (format 0.2.1 `resources`)
// and in its cues, and both stay: the tracks are made from that music with the sound, tempo, count-in, beat and key chosen
// now, and each cue goes to where its beat is at that tempo. Nothing is asked of how a picture looks. In See Song a card
// can be moved, played twice or not at all, or be given another picture, and the video is still the one that was saved.
// (Until 29 December 2026 the video was made afresh from the cards on its pages, and such a one came back with other
// sounds than it had, or in another order.)
//
// A video that has no music it can use, or in which nothing is timed, has only its cards to go by, and the page knows
// which picture is which card (`cardOf`). Then its order stays, and each card in it is a cue with that card's sound and
// length. A picture that is no card has no sound, so it is left out of the order; the round loop and the canon's marks go
// with their cues (src/project/marks.ts).
//
// See Song can give it a song of the teacher's own. One that is here is never put away for the board's tracks, and cues
// that were timed to one stay as they are.
// Pure: no page, no audio context.

import type { LanesStyle } from '../lanes/layout';
import type { PitchDefinition } from '../music/pitch';
import { effectiveOrder, isUntimed, type DraftStep, type DraftTile, type ProjectDraft } from '../project/draft';
import type { ModelTiming } from '../project/model';
import { boardResourceOf, IN_A_KEY, type BoardResource } from '../project/resources';
import { followCanon, followRound, placesByIdentity, type ClearedMark, type EntryKeys } from '../project/marks';
import { boardInLanes, styleAgain } from './board-lanes';
import { BoardError, fileOf, musicOfCards, NO_CARD_OPENED, playable, scheduleOf, soundOf, TRACK_NAMES, tracksOf, type CompiledBoard, type Played } from './compile-board';
import { readingOrder } from './reading-order';

export interface AgainInput extends Played {
    /** The video as it is now: what Save would write of it. */
    readonly video: ProjectDraft;
    /** Whether it was opened with a song, which is on the page. */
    readonly songHeld?: boolean;
    /** What its cues were worked out from the last time (CompiledAgain.cues), if it has been made again here. */
    readonly cues?: Cues;
    /**
     * The lanes style it is owed, being on the conveyor only because the lanes could not show its board (none, if left out
     * or false): where they can show it now, it goes back into them (styleAgain).
     */
    readonly lanesOwed?: LanesStyle | false;
    /** Which card a picture on the board is, and how long it is held; undefined for one that is none. Left out where the page has no cards (a tune written on the stave). */
    cardOf?(tile: DraftTile): { readonly card: string; readonly beats?: number } | undefined;
    readonly date?: string;
}

export interface CompiledAgain extends Omit<CompiledBoard, 'timed' | 'skipped'> {
    /** The marks that could not go with their cues, to be said. */
    readonly cleared: readonly ClearedMark[];
    /** The song the video was saved with, by its name, which is not the board's own and did not come with it: it has the board's now, to be said ('' for none). */
    readonly instead: string;
    readonly cues: Cues;
}

/**
 * What a video's cues are worked out from: the times they had before its audio was first changed on the page, at what tempo
 * and count-in; and `made`, the cues they came to. Every change is worked out from there, not from the change before it. So
 * a cue that one of them leaves no time for (a picture shown in the count-in, with no count-in chosen) is back with the next.
 */
export interface Cues { readonly tempo: number; readonly countIn: number; readonly times: readonly (ModelTiming | undefined)[]; readonly made: string }
const cuesOf = (steps: readonly DraftStep[]): string => JSON.stringify(steps.map(({ id, page, sym, timing }) => [id, page, sym, timing?.start ?? 0, timing?.end ?? 0]));

/** Whether a video has only its cards to be made again from: it has no music that can be used, or nothing in it is timed. */
export const madeFromCards = (video: ProjectDraft): boolean => !boardResourceOf(video.resources) || video.steps.every((step) => isUntimed(step.timing));

/** Two times are one where they are this near: a file's are written in full, and worked out again they may differ in the last figure. */
export const NEAR = 1e-6;

/** What is made again of a video: the music its tracks are made from, its cues and what they were worked out from, and its marks. */
type Again = Pick<ProjectDraft, 'steps' | 'round'> & {
    readonly music: BoardResource; readonly cues: Omit<Cues, 'made'>; readonly style: ProjectDraft['settings']['style']; readonly cleared: readonly ClearedMark[];
};

/** The song a video has that is not its board's own, by its name; '' for none. (See Song writes down the song it holds.) */
const songOf = ({ audioVocalName, audioBackingName }: ProjectDraft['names']): string => {
    const ours: readonly string[] = Object.values(TRACK_NAMES);
    return [audioVocalName, audioBackingName].find((name) => name !== '' && !ours.includes(name)) ?? '';
};
/** Whether any cue of a video starts just as a note of its board does. Timed to another recording none does, but by chance; and a cue moved in See Song does not. */
function onItsBeat(video: ProjectDraft, music: BoardResource): boolean {
    const { events } = scheduleOf(music);
    return video.steps.some(({ timing }) => !isUntimed(timing) && events.some((e) => Math.abs(timing!.start - e.start) < NEAR));
}

/** Where a cue with no time left stands when the next begins with the video itself: a thousandth of a second in, for no time. */
const PASSED = 0.001;

/** A video from the music it was made with: that music, at the tempo chosen now and with its sound, and each cue moved to where its beat is then. */
function fromItsMusic(input: AgainInput, was: BoardResource): Again {
    const { video, tempo } = input, countIn = input.countIn ?? 4, { style } = video.settings;
    // (A cue changed by hand since they were last made is where they are worked out from anew.)
    const cues = input.cues?.made === cuesOf(video.steps) ? input.cues : { tempo: was.definition.tempo, countIn: was.definition.countIn, times: video.steps.map((step) => step.timing) };
    const moved = (seconds: number) => {
        const beats = seconds * cues.tempo / 60, whole = Math.round(beats);
        return Math.max(0, (Math.abs(beats - whole) < NEAR ? whole : beats) - cues.countIn + countIn) * (60 / tempo);
    };
    // An end of 0 is one that was never set. At the tempo and the count-in they were timed at, they are as they were.
    const again = (t: ModelTiming): ModelTiming => ((t.start === 0 && t.end === 0) || (tempo === cues.tempo && countIn === cues.countIn) ? t : { ...t, start: moved(t.start), end: t.end === 0 ? 0 : moved(t.end) });
    const times = cues.times.map((t) => t && again(t));
    // A card shown only in a count-in that is gone, or too short for it now, has no time left. It is given none, where
    // the next begins, and never from 0 to 0: that is a cue never timed, and the page would show that card to the end.
    times.reduceRight((next, t, i) => {
        const gone = !!t && t.end === 0 && cues.times[i]!.end !== 0;
        if (gone) times[i] = { ...t, start: next || PASSED, end: next || PASSED };
        return !t || gone || (t.start === 0 && t.end === 0) ? next : t.start;
    }, 0);
    return {
        music: {
            ...was,
            definition: playable(was.kind, { ...was.definition, tempo, countIn, ...(IN_A_KEY.includes(was.set) && input.tonic !== undefined ? { tonic: input.tonic } : {}) }),
            sound: soundOf(was.kind, input),
        },
        steps: video.steps.map((step, i) => { const at = times[i]; return at ? { ...step, timing: { ...at, direction: step.timing?.direction ?? at.direction } } : step; }),
        cues, round: video.round, style, cleared: [],
    };
}

/** A video from its cards, in the order it plays them; where nobody has set one, as each page is read. */
function fromItsCards(input: AgainInput, cardOf: NonNullable<AgainInput['cardOf']>): Again {
    const { video } = input, { style } = video.settings, drawn = video.steps.length > 0;
    const order: DraftStep[] = drawn ? video.steps : video.pages.flatMap((page, p) => readingOrder(page.tiles).map((sym) => ({ page: p, sym })));
    const cards = order.flatMap((step) => {
        const is = cardOf(video.pages[step.page].tiles[step.sym]);
        return is ? [{ step, card: is.card, beats: is.beats }] : [];
    });
    if (cards.length === 0) throw new BoardError(NO_CARD_OPENED);
    const music = musicOfCards(cards, input), { events } = scheduleOf(music);
    const steps = cards.map(({ step }, i): DraftStep => ({ ...step, timing: { start: events[i].start, end: events[i].end, direction: step.timing?.direction ?? '' } }));

    // With no order set, the marks are places among all the tiles, page by page.
    const before: readonly DraftStep[] = drawn ? video.steps : effectiveOrder(video.pages);
    const keys = (all: readonly DraftStep[]) => all.map((step): EntryKeys => ({ occurrence: step.id, tile: `${step.page}/${step.sym}` }));
    const place = placesByIdentity(keys(before), keys(steps));
    const round = followRound(video.round, place);
    const canon = followCanon({
        entries: style.canonEntries ?? [], starts: style.canonStarts ?? [], ends: style.canonEnds ?? [],
        loopStart: style.canonLoopStart ?? -1, loopEnd: style.canonLoopEnd ?? -1,
    }, place, before.length);
    return {
        music, steps, round: round.round,
        cues: { tempo: input.tempo, countIn: input.countIn ?? 4, times: steps.map((step) => step.timing) },
        style: {
            ...style, canonEntries: canon.marks.entries, canonStarts: canon.marks.starts, canonEnds: canon.marks.ends,
            canonLoopStart: canon.marks.loopStart, canonLoopEnd: canon.marks.loopEnd,
        },
        cleared: [...round.cleared, ...canon.cleared],
    };
}

/**
 * The video made again, with everything else about it as it is: its title, pages and pictures, its look, and the timing
 * correction. Throws a BoardError saying why it cannot be.
 */
export function compileAgain(input: AgainInput): CompiledAgain {
    const { video, cardOf } = input, was = boardResourceOf(video.resources), song = songOf(video.names);
    if (song && input.songHeld) throw new BoardError(`This video has its own song, "${song}", so its audio was not changed.`);
    // Timed to a recording of the teacher's own, its cues say nothing of the board's beat. (Tapped to the board's own tracks
    // they are not on the beats either, but they go with them.)
    if (song && video.steps.some((step) => !isUntimed(step.timing)) && !(was && onItsBeat(video, was))) {
        throw new BoardError(`This video was timed to another recording, "${song}", so its audio was not made again.`);
    }
    if (!was && !cardOf) throw new BoardError('This video came without its music, so its audio was not made again.');
    const { music, steps, cues, round, style, cleared } = cardOf && madeFromCards(video) ? fromItsCards(input, cardOf) : fromItsMusic(input, was!);
    const { full, backing, fileNames, seconds, assets, audio } = tracksOf(music);
    // The lanes show a tune written on the stave in any of its keys.
    const lanes = music.stave ? { ok: true, why: '' } : boardInLanes(music.set, music.kind === 'pitch' ? music.definition as PitchDefinition : null);
    const { alignment: _placed, versions: _made, ...rest } = video;   // what was made of the tracks it had
    const project = fileOf({
        ...rest, steps, round,
        settings: { ...video.settings, style: styleAgain(style, input.lanesOwed ?? false, lanes.ok) },
        names: { ...video.names, audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets: [...(video.assets ?? []).filter((a) => a.kind !== 'audio'), ...assets],
        audio,
        resources: was ? video.resources!.map((r) => (r === was ? music : r)) : [...(video.resources ?? []), music],
    }, input.date);
    return { project, full, backing, fileNames, seconds, lanes, cleared, instead: song, cues: { ...cues, made: cuesOf(steps) } };
}
