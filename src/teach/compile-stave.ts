// Timing a tune written on the stave (Notation → Create, src/workspace/stave-maker.ts): one cue a beat.
//
// The board is the tune drawn on A4 pages (src/notation/stave-page.ts). In the video each line of stave it reaches is a
// picture of that line, and each beat's box is a cue: a picture of the box cut from the same drawing, over the line, timed
// from the tempo. A note held three beats lights its three boxes in turn, and a rest lights its box, so the video lights
// one box a beat from the first box to the end of the tune's last bar (its rests included), as the mock-up the owner
// approved shows. It opens in the lanes (lanesStart, below); its sheet ("Follow the sheet"), where the board is seen
// whole, is one pick away under Style.
//
// The tune is kept as music (format 0.2.1 `resources`, with `stave`: how its notes are shown), in its key and time, so the
// board opens on the stave again as it was written. Its tracks are a Pitch board's (src/teach/compile-pitch.ts): each
// note a bell at its pitch in the key, over the beat, which accents the first beat of each bar of the time chosen.
//
// Pure: the pictures come from the caller (`picture`), drawn as it chooses.

import { parsePitch, toRhythm, type PitchDefinition } from '../music/pitch';
import { schedule } from '../music/rhythm';
import { STAVE_PAGE, boxOf, cueCount, eventsOf, keyOfTune, layoutOf, lineBandOf, type Rect, type StaveTune } from '../notation/stave-board';
import { buildModel, defaultGrid, defaultScaffold, serialize, type ProjectDraft } from '../project';
import type { BoardResource } from '../project/resources';
import { lanesStart } from './board-lanes';
import { BoardError, boardTracks, marksFollowing, type BoardMarks, type CompiledBoard } from './compile-board';
import { GENERATED_AT } from './compile';
import { pitchHitsOf } from './compile-pitch';
import { DEFAULT_PITCH_SOUND, pitchSoundFor } from './pitch-sounds';

/** A picture of the video: a line of stave (shown, not timed) or a beat's box (a cue), where it is on its page. */
export interface StavePlace {
    readonly kind: 'line' | 'box';
    readonly page: number;
    /** A line: which line of its page it is, 0 first. A box: which beat of the tune, 0 first. */
    readonly n: number;
    /** In the page's pixels, on the pixels its picture is cut on (onPictureGrid). */
    readonly rect: Rect;
}

export interface StaveBoardInput {
    readonly title: string;
    readonly tune: StaveTune;
    /** Beats a minute. */
    readonly tempo: number;
    /** An id from src/teach/pitch-sounds.ts; a bell if left out or not known. */
    readonly sound?: string;
    /** Whether the Full track has the beat under the notes (it does if left out). */
    readonly beat?: boolean;
    /** Beats of clicks before the first box; 4 if left out. */
    readonly countIn?: number;
    /** The picture at a place (stavePlaces), as a data URL: the tune drawn, cut out there. */
    readonly picture: (place: StavePlace) => string;
    /** The settings the project carries, where a board is made again and what the person chose must stay. */
    readonly settings?: ProjectDraft['settings'];
    /** The marks of the video it is made again from, which go with their boxes (see compileBoard). */
    readonly marks?: BoardMarks;
    readonly date?: string;
}

/**
 * How many pixels of a picture a page pixel is: the maker draws the board this much larger and cuts each picture from it
 * (src/workspace/stave-maker.ts). Enough for a page shown a whole screen high.
 */
export const PICTURE_SCALE = 2;

/**
 * A place on the pixels the pictures are cut on (a page pixel is PICTURE_SCALE of them), each edge to the nearest. A
 * picture is then cut whole, its shape exactly its place's, so a box's picture lies exactly over its line's picture in
 * the video, the stave lines meeting (a shape a sliver off was drawn a sliver smaller, inside a white edge).
 */
export function onPictureGrid(r: Rect): Rect {
    const k = PICTURE_SCALE;
    const x = Math.round(r.x * k) / k, y = Math.round(r.y * k) / k;
    return { x, y, width: Math.round((r.x + r.width) * k) / k - x, height: Math.round((r.y + r.height) * k) / k - y };
}

/**
 * The pictures of the video a tune makes, page by page: on each page, the lines of stave the tune reaches, in order,
 * then each box from the first to the end of the tune's last bar. A line's picture is drawn first, so its boxes are over it.
 */
export function stavePlaces(tune: StaveTune): StavePlace[][] {
    const layout = layoutOf(tune.time, keyOfTune(tune));
    const pages: { lines: StavePlace[]; boxes: StavePlace[] }[] = [];
    for (let i = 0; i < cueCount(tune); i++) {
        const b = boxOf(layout, i);
        while (pages.length <= b.page) pages.push({ lines: [], boxes: [] });
        const p = pages[b.page];
        if (!p.lines.some((l) => l.n === b.line)) p.lines.push({ kind: 'line', page: b.page, n: b.line, rect: onPictureGrid(lineBandOf(b.line)) });
        p.boxes.push({ kind: 'box', page: b.page, n: i, rect: onPictureGrid(b.rect) });
    }
    return pages.map((p) => [...p.lines, ...p.boxes]);
}

/** The tune as a board's music: its key's tonic, its time, and each note and rest an event, every empty box to the end of its last bar a rest. */
export function musicOf(tune: StaveTune, title: string, tempo: number, countIn: number): PitchDefinition {
    try {
        return parsePitch({
            version: 1, id: 'my-board', title, tempo, beatsPerBar: tune.time, countIn, tonic: tune.tonic,
            events: eventsOf(tune).map((e, i) => ({ id: `note-${i + 1}`, degree: e.degree, octave: e.octave, beats: e.beats })),
        });
    } catch (e) {
        throw new BoardError((e as Error).message);
    }
}

/**
 * The tune as the board's music, as a project keeps it (format 0.2.1 `resources`): its key, time, notes and rests, the
 * sound it is played with, and how its notes are shown, so the board opens on the stave as it was written. Throws a
 * BoardError where the tune cannot be music yet (no notes) or is too long.
 */
export function staveMusicOf(tune: StaveTune, input: Pick<StaveBoardInput, 'title' | 'tempo' | 'sound' | 'beat' | 'countIn'>): BoardResource {
    if (!tune.notes.some((n) => n.step !== null)) throw new BoardError('Write a note on the stave first.');
    const definition = musicOf(tune, input.title, input.tempo, input.countIn ?? 4);
    const sound = pitchSoundFor(input.sound ?? '') ? input.sound! : DEFAULT_PITCH_SOUND;
    return { id: 'board', kind: 'pitch', set: 'notation', definition, sound: { sound, beat: input.beat !== false }, stave: { colours: tune.colours, names: tune.names } };
}

/** The project and tracks for a tune written on the stave. Throws a BoardError saying what is wrong (no notes, too long). */
export function compileStave(input: StaveBoardInput): CompiledBoard {
    const { tune } = input;
    const music = staveMusicOf(tune, input);
    const def = music.definition as PitchDefinition;
    const sound = music.sound.sound!;
    const sched = schedule(toRhythm(def));
    const { clicks, bells, seconds } = pitchHitsOf(def, sound);
    const { full, backing, fileNames, assets, audio } = boardTracks(clicks, bells, seconds, input.beat);

    // Each box is a beat of its note, timed as the beats of the audio are: box j of a note from its j-th beat to the next.
    const times: { start: number; end: number }[] = [];
    sched.events.forEach((e) => {
        for (let j = 0; j < e.beats; j++) times.push({ start: (e.startBeat + j) * sched.beatSeconds, end: (e.startBeat + j + 1) * sched.beatSeconds });
    });

    const places = stavePlaces(tune);
    // The cue of each box, in the order of the beats: its page, and its place among that page's pictures.
    const cues = places.flatMap((ps, page) => ps.flatMap((p, tile) => (p.kind === 'box' ? [{ page, tile, n: p.n }] : [])));
    const { round, settings, cleared } = marksFollowing(input.marks, cues, input.settings ?? {
        // Seen three ways at once, in the lanes: its rhythm cards, its stave and its bells, lit on the same beat (lanesStart).
        // Until 23 December 2026 it started as its sheet, which is still one press away.
        style: lanesStart(),
        grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view',
    });

    const draft: ProjectDraft = {
        title: input.title,
        mode: 'karaoke',
        pages: places.map((ps) => ({
            width: STAVE_PAGE.width, height: STAVE_PAGE.height, legacySequence: [],
            tiles: ps.map((p) => ({ x: p.rect.x, y: p.rect.y, width: p.rect.width, height: p.rect.height, picture: input.picture(p) })),
        })),
        steps: cues.map((c) => ({ page: c.page, sym: c.tile, timing: { start: times[c.n].start, end: times[c.n].end, direction: '' } })),
        round,
        settings,
        names: { pdfName: '', imageNames: [], audioVocalName: fileNames.full, audioBackingName: fileNames.backing },
        assets,
        audio,
        // The tune as it was written, so the board opens on the stave as it was (format 0.2.1, with how its notes are shown).
        resources: [JSON.parse(JSON.stringify(music))],
    };
    const { model, issues } = buildModel(draft);
    if (issues.length > 0) throw new BoardError(`The board could not be built cleanly: ${issues.map((i) => i.message).join(' ')}`);
    // The lanes can always show a tune written on the stave as it is made: its cues are one a beat, each on its box.
    return { project: serialize(model, { date: input.date ?? GENERATED_AT }), full, backing, fileNames, seconds, timed: cues.length, skipped: 0, cleared, lanes: { ok: true, why: '' } };
}
