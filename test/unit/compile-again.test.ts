// A board's video made again (src/teach/compile-again.ts): opened from a file without its two tracks, or its audio changed
// on the Result view. It is played as it was saved: from the music it was made with, in its own order, with its cues where
// their beats are at the tempo chosen now. Only a video with no music it can use is made from its cards.
import { describe, expect, it } from 'vitest';
import { AssetStore } from '../../src/assets';
import { KEYS, keyName } from '../../src/music/pitch';
import { NEW_TUNE, write, type StaveTune } from '../../src/notation/stave-board';
import { defaultStyle, loadProject, migrate, sheetModeOf, toDraft, type BoardResource, type DraftStep, type ProjectDraft, type ProjectModel, type SaveFile } from '../../src/project';
import { lanesStart } from '../../src/teach/board-lanes';
import { staveKeyFor } from '../../src/teach/board-stave';
import { compileAgain, madeFromCards, type AgainInput } from '../../src/teach/compile-again';
import { BoardError, compileBoard, NO_CARD_OPENED, TRACK_NAMES, type BoardInput, type BoardPage, type CompiledAudio } from '../../src/teach/compile-board';
import { compileStave, type StavePlace } from '../../src/teach/compile-stave';
import { HAND_RESOURCES, PITCH_RESOURCES, RESOURCE_SETS, type ResourceSet } from '../../src/teach/resource-sets';
import type { StyleConfig } from '../../src/types';

type Card = { readonly card: string; readonly beats?: number };
/** A picture that says which card it is, so that `cardOf` can read it back as the page does. */
const pictureOf = ({ card, beats }: Card) => `data:image/jpeg;base64,${card}/${beats ?? ''}`;
const OWN = 'data:image/png;base64,own';
const cardOf: AgainInput['cardOf'] = ({ picture = '' }) => {
    const [, card, beats] = /^data:image\/jpeg;base64,([a-z0-9-]+)\/(\d*)$/.exec(picture) ?? [];
    return card === undefined ? undefined : { card, ...(beats ? { beats: Number(beats) } : {}) };
};
/** A page of cards in rows of four; a null is a picture of the teacher's own. */
const page = (...cards: (Card | null)[]): BoardPage => ({
    width: 794, height: 1123,
    tiles: cards.map((c, i) => ({ x: (i % 4) * 180, y: Math.floor(i / 4) * 200, width: 150, height: 150, picture: c ? pictureOf(c) : OWN, ...c })),
});
const played = (set: ResourceSet) => ({ title: set.boardTitle, area: set.timing === 'held' ? 'pitch' as const : 'rhythm' as const, set: set.id, tempo: 80, instrument: 'clap', sound: 'bell', beat: true, countIn: 4, tonic: 60 });
type Over = Partial<Omit<BoardInput, 'pages'>>;
const board = (set: ResourceSet, pages: BoardPage[], over: Over = {}) => compileBoard({ ...played(set), pages, ...over });

/** What the page has of a video that has been opened: what Save would write of it (MakeDoor.video). */
function videoOf({ project }: { readonly project: SaveFile }): ProjectDraft {
    const read = migrate(project);
    if (read.ok === false) throw new Error('The file could not be read.');
    expect(read.issues).toEqual([]);
    return toDraft(read.model);
}
const again = (set: ResourceSet, video: ProjectDraft, over: Over & Partial<Pick<AgainInput, 'lanesOwed' | 'cardOf' | 'songHeld' | 'cues'>> = {}) => compileAgain({ ...played(set), video, cardOf, ...over });
const musicIn = ({ project }: { readonly project: SaveFile }): BoardResource => project.resources![0];
const times = ({ project }: { readonly project: SaveFile }) => project.timings.map((t) => [t.st, t.et]);
/** The order a project plays its tiles in, by page and place. */
const order = ({ project }: { readonly project: SaveFile }) => project.globalSequence.map((s) => [s.page, s.sym]);
const same = (a: CompiledAudio, b: CompiledAudio) => {
    expect(a.project).toEqual(b.project);
    expect(Buffer.from(a.full).equals(Buffer.from(b.full)), 'the Full track').toBe(true);
    expect(Buffer.from(a.backing).equals(Buffer.from(b.backing)), 'the Backing track').toBe(true);
    expect([a.seconds, a.fileNames]).toEqual([b.seconds, b.fileNames]);
};

/** A board of each set of cards: two pages, one with a picture of the teacher's own between its cards, a card twice. */
const boardOf = (set: ResourceSet): BoardPage[] => {
    const held = set.timing === 'held', cards = set.cards.map((c, i): Card => ({ card: c.id, ...(held ? { beats: (i % 4) + 1 } : {}) }));
    return [page(cards[0], null, cards[1], cards[2], cards[0]), page(cards[3], cards[4])];
};
/** What the Audio panel can change, one at a time and all at once. */
const CHANGES: [string, Over][] = [
    ['nothing', {}], ['the tempo', { tempo: 132 }], ['a tempo whose beats are no round number of seconds', { tempo: 71 }], ['the count-in', { countIn: 2 }], ['no count-in', { countIn: 0 }],
    ['the beat', { beat: false }], ['the sound', { instrument: 'woodblock', sound: 'xylophone' }], ['the key', { tonic: 62 }],
    ['all of them', { tempo: 57, countIn: 7, beat: false, instrument: 'shaker', sound: 'organ', tonic: 65 }],
];
/** Each of them is tried on one set of a kind; on the others, none of them and all of them. */
const changesFor = (set: ResourceSet) => (set === RESOURCE_SETS[0] || set === PITCH_RESOURCES ? CHANGES : [CHANGES[0], CHANGES[CHANGES.length - 1]]);

describe('a video made again, changed under Audio, is the one its board would make so', () => {
    for (const set of RESOURCE_SETS) {
        it(`of ${set.kind}`, () => {
            const pages = boardOf(set), first = videoOf(board(set, pages));
            for (const [what, over] of changesFor(set)) {
                const made = again(set, first, over);
                expect(made.cleared, what).toEqual([]);
                same(made, board(set, pages, over));
            }
            // And from there back: what it was made with last is what it is changed from.
            same(again(set, videoOf(again(set, first, CHANGES[CHANGES.length - 1][1]))), board(set, pages));
        });
    }
    it('of a tune written on the stave, which has no cards, and whose key is its own', () => {
        const picture = (p: StavePlace) => `data:image/png;base64,${p.kind}${p.page}x${p.n}`;
        const tune: StaveTune = ([[-2, 1], [2, 2], [4, 3], [1, 2]] as const).reduce((t, [step, beats], i, all) => write(t, all.slice(0, i).reduce((n, [, b]) => n + b, 0), step, beats), { ...NEW_TUNE, tonic: 55, colours: true });
        const make = (over: Over) => compileStave({ title: 'My tune', tune, tempo: 80, picture, ...over });
        const first = videoOf(make({}));
        for (const [what, { tonic, ...over }] of CHANGES) {
            const made = compileAgain({ title: 'My tune', area: 'pitch', set: 'notation', tempo: 80, sound: 'bell', beat: true, countIn: 4, ...over, tonic, video: first });
            same(made, make(over));
            expect(made.lanes, what).toEqual({ ok: true, why: '' });
        }
    });
    it('opens cleanly, the same each time it is made', async () => {
        const video = videoOf(board(PITCH_RESOURCES, boardOf(PITCH_RESOURCES))), made = again(PITCH_RESOURCES, video, { tempo: 100 });
        expect(JSON.stringify(again(PITCH_RESOURCES, video, { tempo: 100 }).project)).toBe(JSON.stringify(made.project));
        const seen: ProjectModel[] = [];
        const outcome = await loadProject({ json: made.project }, new AssetStore(), { prepare: async (m) => m, commit: (m) => { seen.push(m); } });
        expect(outcome.ok && outcome.issues).toEqual([]);
        expect(seen).toHaveLength(1);
    });
});

describe('a video is made again as it was saved, whatever was done to it since its board made it', () => {
    const [d, r, m] = ['do', 're', 'mi'].map((card): Card => ({ card, beats: 1 }));
    const pages = [page(d, { ...r, beats: 2 }, m)];
    const made = () => videoOf(board(PITCH_RESOURCES, pages));
    /** The same, its steps in another order and their timings as given. */
    const withSteps = (video: ProjectDraft, steps: DraftStep[]): ProjectDraft => ({ ...video, steps });

    it('its order is its own: a card played again, played later, or left out', () => {
        const video = made(), [first, second, third] = video.steps;
        // In See Song: Re left out, Do sung again at the end, in Mi's place; each timed by hand.
        const at = (start: number, end: number) => ({ start, end, direction: '' });
        const sung = withSteps(video, [{ ...third, timing: at(3, 3.75) }, { ...first, timing: at(3.75, 5.25) }, { page: 0, sym: 2, timing: at(5.25, 6) }]);
        const now = again(PITCH_RESOURCES, videoOf({ project: again(PITCH_RESOURCES, sung).project }), { tempo: 40 });
        expect(order(now)).toEqual([[0, 2], [0, 0], [0, 2]]);
        expect(times(now)).toEqual([[6, 7.5], [7.5, 10.5], [10.5, 12]]);
        // What is heard is the tune it was made with, note for note.
        expect(musicIn(now).definition).toEqual({ ...musicIn(board(PITCH_RESOURCES, pages)).definition, tempo: 40 });
        expect(Buffer.from(now.full).equals(Buffer.from(board(PITCH_RESOURCES, pages, { tempo: 40 }).full))).toBe(true);
        expect(second.id).not.toBe(first.id);
    });
    it('a card that has been moved on its page, given another picture, or taken off, sounds as it did', () => {
        const video = made(), [p] = video.pages;
        const moved: ProjectDraft = { ...video, pages: [{ ...p, tiles: [{ ...p.tiles[0], x: 600, y: 700 }, { ...p.tiles[1], picture: OWN }, { ...p.tiles[2], picture: pictureOf(d) }] }] };
        const now = again(PITCH_RESOURCES, moved, { sound: 'organ' });
        expect(now.project.pages[0].symbols.map(({ x, y, customImageBase64 }) => [x, y, customImageBase64])).toEqual([[600, 700, OWN], [180, 0, OWN], [360, 0, pictureOf(d)]].map(([x, y, src], i) => (i === 0 ? [x, y, pictureOf(d)] : [x, y, src])));
        expect(times(now)).toEqual(times(board(PITCH_RESOURCES, pages)));
        expect(Buffer.from(now.full).equals(Buffer.from(board(PITCH_RESOURCES, pages, { sound: 'organ' }).full))).toBe(true);
        // Mi taken off the page, and its cue with it: the tune is still whole.
        const less: ProjectDraft = { ...video, pages: [{ ...p, tiles: p.tiles.slice(0, 2) }], steps: video.steps.slice(0, 2) };
        const without = again(PITCH_RESOURCES, less);
        expect(times(without)).toEqual(times(board(PITCH_RESOURCES, pages)).slice(0, 2));
        expect(musicIn(without).definition.events).toHaveLength(3);
    });
    it('a cue timed by hand goes with its beat; one that was never timed, or never ended, is left so', () => {
        const video = made(), [first, second, third] = video.steps;
        const by: DraftStep[] = [
            { ...first, timing: { start: 3.1, end: 4.35, direction: 'up' } },
            { ...second, timing: { start: 0, end: 0, direction: '' } },   // as See Song keeps one that is not timed
            { ...third, timing: { start: 5.05, end: 0, direction: '' } },
        ];
        // 80 beats a minute and four to count in, then 60 and two: two beats earlier, and each a second long.
        const now = again(PITCH_RESOURCES, withSteps(video, by), { tempo: 60, countIn: 2 });
        const beat = (seconds: number) => seconds * 80 / 60 - 2;
        expect(now.project.timings.map((t) => t.dir)).toEqual(['up', '', '']);
        [[beat(3.1), beat(4.35)], [0, 0], [beat(5.05), 0]].forEach(([st, et], i) => {
            expect(now.project.timings[i].st, `cue ${i + 1}`).toBeCloseTo(st, 9);
            expect(now.project.timings[i].et, `cue ${i + 1}`).toBeCloseTo(et, 9);
        });
        // A longer count-in puts off what is timed, and gives no time to what is not.
        const longer = again(PITCH_RESOURCES, withSteps(video, by), { countIn: 6 }).project.timings;
        [[4.6, 5.85], [0, 0], [6.55, 0]].forEach(([st, et], i) => {
            expect(longer[i].st, `cue ${i + 1}, a longer count-in`).toBeCloseTo(st, 9);
            expect(longer[i].et, `cue ${i + 1}, a longer count-in`).toBeCloseTo(et, 9);
        });
        // One in the count-in, which is shorter now, is not before the beginning.
        const early = withSteps(video, [{ ...first, timing: { start: 0.75, end: 3.75, direction: '' } }, second, third]);
        expect(times(again(PITCH_RESOURCES, early, { countIn: 0 }))[0]).toEqual([0, 0.75]);
        // With the same tempo and count-in every time is the one it had, to the last figure.
        expect(again(PITCH_RESOURCES, withSteps(video, by), { sound: 'organ' }).project.timings).toEqual(now.project.timings.map((t, i) => ({ ...t, st: by[i].timing?.start ?? 0, et: by[i].timing?.end ?? 0 })));
    });
    it('changed and changed back, its cues have the times they had, to the last figure: those too that a change between left no time for', () => {
        const video = made(), [first, second, third] = video.steps;
        const by = (...times: [number, number][]) => withSteps(video, [first, second, third].map((step, i) => ({ ...step, timing: { start: times[i][0], end: times[i][1], direction: `d${i}` } })));
        /** Made again for one change after another, as the page does it: each from the video as it is then, and what its cues were worked out from. */
        const through = (from: ProjectDraft, ...changes: Over[]) => {
            let now = from, cues: AgainInput['cues'], made = again(PITCH_RESOURCES, from);
            for (const over of changes) { made = again(PITCH_RESOURCES, now, { ...over, cues }); now = videoOf(made); cues = made.cues; }
            return { now, cues, times: times(made) };
        };
        // One is shown all through the count-in and to the first note, one is in the count-in, and one is after it.
        const counted = by([0, 3], [2.2, 3], [3.31, 4.4]), back = { tempo: 80, countIn: 4 };
        const none = through(counted, { tempo: 60, countIn: 0 }), [, , [from]] = none.times;
        expect(from).toBeCloseTo(3.31 * 80 / 60 - 4, 9);
        expect(none.times.slice(0, 2), 'with no count-in there is no time for the two: they stand where the next begins').toEqual([[from, from], [from, from]]);
        for (const between of [[{ countIn: 0 }], [{ countIn: 2 }], [{ tempo: 60, countIn: 0 }, { tempo: 71 }, { countIn: 1, tempo: 133 }]]) {
            const { now, times: seconds } = through(counted, ...between, back);
            expect(seconds, JSON.stringify(between)).toEqual([[0, 3], [2.2, 3], [3.31, 4.4]]);
            expect(now.steps.map((step) => step.timing!.direction)).toEqual(['d0', 'd1', 'd2']);
        }
        // One changed by hand since is where all of them are worked out from anew.
        const { now, cues } = through(counted, { tempo: 60 }), [, , last] = now.steps;
        expect(last.timing!.start).toBeCloseTo(3.31 * 80 / 60, 9);
        const nudged = { ...now, steps: [now.steps[0], now.steps[1], { ...last, timing: { ...last.timing!, start: 4.6 } }] };
        expect(times(again(PITCH_RESOURCES, nudged, { ...back, cues }))[2][0]).toBeCloseTo(4.6 * 60 / 80, 9);
        // A direction changed since is the one it has, and the times are still those it was saved with.
        const turned = again(PITCH_RESOURCES, { ...now, steps: now.steps.map((step) => ({ ...step, timing: { ...step.timing!, direction: 'new' } })) }, { ...back, cues });
        expect([times(turned), turned.project.timings.map((t) => t.dir)]).toEqual([[[0, 3], [2.2, 3], [3.31, 4.4]], ['new', 'new', 'new']]);
    });
    it('a card shown only in a count-in that is gone is given no time, and never from 0 to 0, which would be a cue never timed: the page shows such a card to the end', () => {
        const video = made(), [first, second, third] = video.steps, extra = { ...first, id: 'o99' };
        const counted = (...early: ([number, number] | null)[]) => {
            const added = early.map((t, i) => ({ ...extra, id: `o9${i}`, timing: t ? { start: t[0], end: t[1], direction: '' } : undefined }));
            return withSteps(video, [...added, first, second, third] as typeof video.steps);
        };
        /** What the page shows at a moment: the first cue that has it, one with no end having all there is. */
        const shownAt = (all: number[][], seconds: number) => all.findIndex(([start, end]) => seconds >= start && seconds < (end || 99999));
        const at = (from: ProjectDraft, countIn: number) => times(again(PITCH_RESOURCES, from, { countIn }));
        const music = times(again(PITCH_RESOURCES, video, { countIn: 0 }));
        // With no count-in the first note begins with the video.
        const none = at(counted([2.2, 3]), 0);
        expect(none).toEqual([[0.001, 0.001], ...music]);
        expect(music.map(([start, end]) => shownAt(none, (start + end) / 2)), 'each card as its note sounds').toEqual([1, 2, 3]);
        expect(shownAt(none, 0), 'from the first moment').toBe(1);
        // A count-in too short for it now: what is before the first note is as it is with no such card.
        const [[start, end], [note]] = at(counted([0.4, 1.2]), 2);
        expect([start, end]).toEqual([note, note]);
        expect(note).toBeCloseTo(1.5, 9);
        // Two of them, and one never timed among them, which is left so, and is not the next to begin.
        expect(at(counted([0, 1.5], null, [1.5, 3]), 0).slice(0, 3)).toEqual([[0.001, 0.001], [0, 0], [0.001, 0.001]]);
        for (const never of [null, [0, 0]] as (null | [number, number])[]) expect(at(counted([0.4, 1.2], never), 2).slice(0, 2)).toEqual([[note, note], [0, 0]]);
        // One that is only partly before the beginning has the part that is left.
        expect(at(counted([2.2, 3]), 1)[0]).toEqual([0, 0.75]);
    });
    it('its title, its look, its marks, its grid and its timing correction stay as they are', () => {
        const video = made();
        const style: StyleConfig = {
            ...defaultStyle(), presentationMode: 'spotlight', roundEnabled: true, canonEnabled: true, canonVoices: 3,
            canonEntries: [1, 2, -1], canonStarts: [1, 0, 0], canonEnds: [2, -1, -1], canonLoopStart: 1, canonLoopEnd: 2,
        };
        const theirs: ProjectDraft = {
            ...video, title: 'Autumn', round: { start: 1, end: 2 },
            settings: { ...video.settings, style, latencyOffset: 0.25, grid: { ...video.settings.grid, board: { across: 3, down: 2 } } },
            names: { ...video.names, pdfName: 'autumn.pdf', imageNames: ['leaf.png'] },
            steps: video.steps.map((s, i) => ({ ...s, removalLevel: i })),
        };
        const now = again(PITCH_RESOURCES, theirs, { tempo: 100, tonic: 63 }), back = videoOf(now);
        expect(now.cleared).toEqual([]);
        expect([back.title, back.round, back.settings, back.names]).toEqual([theirs.title, theirs.round, theirs.settings, theirs.names]);
        expect(back.steps.map((s) => [s.id, s.removalLevel])).toEqual(video.steps.map((s, i) => [s.id, i]));
        expect(back.ids).toEqual(video.ids);
        // The music keeps the title of the board it was made from: that is the tune's.
        expect(musicIn(now).definition.title).toBe(PITCH_RESOURCES.boardTitle);
    });
    it('its two tracks are the new ones alone, and what was made of those before does not stay', () => {
        const video = made(), pdf = { id: `sha256:${'a'.repeat(64)}`, kind: 'pdf' as const, bytes: 12, name: 'page.pdf' };
        const alignment = {
            offsetSec: 0.2, driftPpm: 0, levelDb: 0, confidence: 1, status: 'offset' as const, method: 'manual' as const, checked: true,
            checkedHashes: { full: video.audio!.full!, backing: video.audio!.backing! },
        };
        const now = again(PITCH_RESOURCES, { ...video, assets: [...video.assets!, pdf], alignment, versions: { reducedVocal: { voice: 0.5 } } }, { tempo: 100 });
        const kept = now.project.assets!;
        expect(kept.filter((a) => a.kind === 'pdf')).toEqual([pdf]);
        expect(kept.filter((a) => a.kind === 'audio').map((a) => a.name).sort()).toEqual([TRACK_NAMES.backing, TRACK_NAMES.full]);
        expect(kept.map((a) => a.id)).toEqual(expect.arrayContaining([now.project.audio!.full, now.project.audio!.backing]));
        const back = videoOf(now);
        expect([back.alignment, back.versions]).toEqual([undefined, undefined]);
    });
    it('other music that its file holds stays, in its place', () => {
        const video = made(), other: BoardResource = { ...video.resources![0], id: 'other' };
        const now = again(PITCH_RESOURCES, { ...video, resources: [other, video.resources![0]] }, { tempo: 100 });
        expect(now.project.resources!.map((r) => [r.id, r.definition.tempo])).toEqual([['other', 80], ['board', 100]]);
    });
});

// The three lanes are the style a video of a board of bells starts in, where the stave can write its key (board-lanes.ts).
describe('the style of a video made again', () => {
    const bells = [page({ card: 'do', beats: 1 }, { card: 're', beats: 2 }, { card: 'do-high', beats: 1 })], E_FLAT = 63, F = 65;
    const inStyle = (presentationMode: StyleConfig['presentationMode'], more: Partial<StyleConfig> = {}, set = PITCH_RESOURCES, pages = bells): ProjectDraft => {
        const video = videoOf(board(set, pages));
        return { ...video, settings: { ...video.settings, style: { ...defaultStyle(), presentationMode, sheetMode: sheetModeOf(presentationMode), ...more } } };
    };
    /** Made again from its music, and from its cards: the same style either way. */
    const styleOf = (video: ProjectDraft, over: Parameters<typeof again>[2] = {}, set = PITCH_RESOURCES) => {
        const [one, other] = [video, { ...video, resources: undefined }].map((its) => again(set, its, over).project.styleConfig);
        expect(one).toEqual(other);
        return one;
    };
    it('is the one it had: in any key it is not put into the lanes, nor taken out of them', () => {
        for (const mode of ['spotlight', 'conveyor', 'lanes', 'lanesGrid'] as const) {
            for (const tonic of [F, E_FLAT]) expect(styleOf(inStyle(mode), { tonic }), `${mode}, in ${keyName(tonic)}`).toEqual({ ...defaultStyle(), presentationMode: mode, sheetMode: sheetModeOf(mode) });
        }
        // Nor where the video was owed the lanes: Spotlight was chosen since.
        expect(styleOf(inStyle('spotlight'), { tonic: F, lanesOwed: 'lanes' }).presentationMode).toBe('spotlight');
    });
    it('is the lanes again where it is on the conveyor for want of them, in a key the stave writes; one that is owed nothing stays', () => {
        for (const tonic of KEYS) {
            for (const owed of ['lanes', 'lanesGrid'] as const) {
                const now = styleOf(inStyle('conveyor'), { tonic, lanesOwed: owed });
                expect(now, `${owed}, in ${keyName(tonic)}`).toEqual(staveKeyFor(tonic) === undefined ? defaultStyle() : { ...lanesStart(), presentationMode: owed, sheetMode: true });
            }
        }
        expect(styleOf(inStyle('conveyor'), { tonic: F, lanesOwed: false })).toEqual(defaultStyle());
        // With a round set up on the conveyor it stays there: the lanes draw no round.
        expect(styleOf(inStyle('conveyor', { roundEnabled: true }), { tonic: F, lanesOwed: 'lanes' }).presentationMode).toBe('conveyor');
        // Hand signs are never the lanes', so their conveyor is theirs whatever is said to be owed.
        const hands = [page({ card: 'hand-do', beats: 1 }, { card: 'hand-mi', beats: 2 })];
        expect(styleOf(inStyle('conveyor', {}, HAND_RESOURCES, hands), { tonic: F, lanesOwed: 'lanes' }, HAND_RESOURCES).presentationMode).toBe('conveyor');
    });
    it('with whether the lanes can show it now, and why not, as its board would say', () => {
        for (const tonic of [F, E_FLAT]) expect(again(PITCH_RESOURCES, inStyle('lanes'), { tonic }).lanes).toEqual(board(PITCH_RESOURCES, bells, { tonic }).lanes);
        expect(again(PITCH_RESOURCES, inStyle('lanes'), { tonic: E_FLAT }).lanes.ok).toBe(false);
    });
});

describe('a video that has a song of the teacher\'s own, from See Song', () => {
    const video = videoOf(board(PITCH_RESOURCES, boardOf(PITCH_RESOURCES)));
    const named = (name: string, late: number, of = video): ProjectDraft => ({
        ...of, names: { ...of.names, audioVocalName: name },
        steps: of.steps.map((s) => ({ ...s, timing: { ...s.timing!, start: s.timing!.start + late, end: s.timing!.end + late } })),
    });
    const withoutMusic = (of: ProjectDraft): ProjectDraft => ({ ...of, resources: undefined });
    const TIMED_TO_IT = /^This video was timed to another recording, "song\.mp3", so its audio was not made again\.$/;

    it('and is timed to it is left as it is, and that is said: its cues are the song\'s, not the board\'s', () => {
        expect(() => again(PITCH_RESOURCES, named('song.mp3', 0.31))).toThrow(TIMED_TO_IT);
        // With no voice track it is known by its backing track's name; and where the voice is the board's own too.
        for (const vocal of ['', TRACK_NAMES.full]) {
            const backing = named(vocal, 0.31);
            expect(() => again(PITCH_RESOURCES, { ...backing, names: { ...backing.names, audioBackingName: 'song.mp3' } }), `the voice "${vocal}"`).toThrow(TIMED_TO_IT);
        }
    });
    it('so is one that has no music to go by, whose cards would be made into other cues: bells, and fruit', () => {
        for (const set of [PITCH_RESOURCES, RESOURCE_SETS[0]]) {
            const its = withoutMusic(videoOf(board(set, boardOf(set))));
            // (Nothing says of these cues that they are on the board's beat, though they are.)
            for (const late of [0, 0.31]) expect(() => again(set, named('song.mp3', late, its)), `${set.kind}, ${late} s late`).toThrow(TIMED_TO_IT);
        }
    });
    it('that song, here with it, is never put away for the board\'s tracks: whatever its cues are, with music to go by or none, and that is said', () => {
        const ITS_OWN = /^This video has its own song, "song\.mp3", so its audio was not changed\.$/;
        for (const set of [PITCH_RESOURCES, RESOURCE_SETS[0]]) {
            const its = videoOf(board(set, boardOf(set))), untimed = { ...its, steps: its.steps.map((s) => ({ ...s, timing: undefined })) };
            for (const one of [its, untimed, withoutMusic(its), withoutMusic(untimed)]) {
                expect(() => again(set, { ...one, names: { ...one.names, audioVocalName: 'song.mp3' } }, { songHeld: true, tempo: 100 }), set.kind).toThrow(ITS_OWN);
            }
            // The board's own tracks, from a package it was saved in whole, are the ones that are changed.
            expect(() => again(set, named(TRACK_NAMES.full, 0), { songHeld: true, tempo: 100 }), set.kind).not.toThrow();
        }
    });
    it('is made again where any of its cues is on one of the board\'s notes: the song only gave it its name. Whose song that was is said, for it has the board\'s own sounds now', () => {
        const saved = named('song.mp3', 0), now = again(PITCH_RESOURCES, saved);
        expect(times(now)).toEqual(times(board(PITCH_RESOURCES, boardOf(PITCH_RESOURCES))));
        expect(videoOf(now).names, 'and it is named for the tracks it has now').toMatchObject({ audioVocalName: TRACK_NAMES.full, audioBackingName: TRACK_NAMES.backing });
        const oneLeft = named('song.mp3', 0.31);
        oneLeft.steps[2] = video.steps[2];
        expect([now.instead, again(PITCH_RESOURCES, oneLeft).instead]).toEqual(['song.mp3', 'song.mp3']);
        expect(again(PITCH_RESOURCES, videoOf(now)).instead, 'the next time it is the board\'s').toBe('');
    });
    it('where no other song is named it is the board\'s, by hand timed or not, and there is nothing to say', () => {
        for (const vocal of [TRACK_NAMES.full, '']) {
            const now = again(PITCH_RESOURCES, named(vocal, 0.31));
            expect(times(now)[0][0], vocal).toBeCloseTo(3.31, 9);
            expect(now.instead, vocal).toBe('');
        }
    });
    it('is not one in which nothing is timed, whatever its song is called: a tune on the stave, which has its music alone to go by, is made again from it', () => {
        const picture = (place: StavePlace) => `data:image/png;base64,${place.kind}${place.n}`, tune = write(NEW_TUNE, 0, 2, 1);
        const first = videoOf(compileStave({ title: 'My tune', tune, tempo: 80, picture }));
        const cleared: ProjectDraft = { ...first, names: { ...first.names, audioVocalName: 'song.mp3' }, steps: first.steps.map((s) => ({ ...s, timing: undefined })) };
        const now = compileAgain({ title: 'My tune', area: 'pitch', set: 'notation', tempo: 100, sound: 'bell', video: cleared });
        expect(Buffer.from(now.full).equals(Buffer.from(compileStave({ title: 'My tune', tune, tempo: 100, picture }).full))).toBe(true);
        expect(times(now).every(([start, end]) => start === 0 && end === 0), 'and nothing in it has a time').toBe(true);
    });
});

describe('a video with no music it can use, or in which nothing is timed, is made from its cards', () => {
    const [b, c, p, a, s] = ['beet', 'cherry', 'pineapple', 'avocado', 'shh'].map((card): Card => ({ card }));
    const RHYTHM = RESOURCE_SETS[0], fruit = [page(b, c, p, a, s)];
    const less = (video: ProjectDraft): ProjectDraft => ({ ...video, resources: undefined });
    const made = (pages = fruit) => less(videoOf(board(RHYTHM, pages)));

    it('where it is as its board made it, it is the same video as its board would make', () => {
        for (const set of RESOURCE_SETS) {
            const pages = boardOf(set), video = less(videoOf(board(set, pages)));
            expect(madeFromCards(video)).toBe(true);
            for (const [what, over] of [CHANGES[0], CHANGES[CHANGES.length - 1]]) {
                const now = again(set, video, over);
                expect(now.cleared, what).toEqual([]);
                same(now, board(set, pages, over));
            }
        }
        const untimed = videoOf(board(RHYTHM, fruit));
        expect(madeFromCards(untimed)).toBe(false);
        const none: ProjectDraft = { ...untimed, steps: untimed.steps.map(({ timing: _t, ...step }) => step) };
        expect(madeFromCards(none), 'music it has, but nothing timed').toBe(true);
        same(again(RHYTHM, none), board(RHYTHM, fruit));
    });
    it('its own order stays, and each card in it sounds as it is', () => {
        const video = made(), [beet, cherry, , avocado] = video.steps;
        const now = again(RHYTHM, { ...video, steps: [avocado, beet, { page: 0, sym: 0 }, cherry] }, { tempo: 60 });
        expect(order(now)).toEqual([[0, 3], [0, 0], [0, 0], [0, 1]]);
        expect(times(now)).toEqual([[4, 5], [5, 6], [6, 7], [7, 8]]);
        expect(musicIn(now).definition).toEqual(musicIn(board(RHYTHM, [page(a, b, b, c)], { tempo: 60 })).definition);
    });
    it('where nobody has set an order it is read as a page is, by rows, whatever order its tiles are held in', () => {
        const video = made([page(b, c)]), [one] = video.pages;
        const turned: ProjectDraft = { ...video, steps: [], pages: [{ ...one, tiles: [...one.tiles].reverse() }, { ...one, tiles: one.tiles.map(({ id: _id, ...t }) => t) }] };
        const now = again(RHYTHM, turned);
        expect(order(now)).toEqual([[0, 1], [0, 0], [1, 0], [1, 1]]);
        expect(musicIn(now).definition).toEqual(musicIn(board(RHYTHM, [page(b, c, b, c)])).definition);
    });
    it('the way a cue goes, and how soon it is taken away, stay on it', () => {
        const video = made();
        const now = again(RHYTHM, { ...video, steps: video.steps.map((step, i) => ({ ...step, removalLevel: i, timing: { ...step.timing!, direction: `d${i}` } })) });
        expect(now.project.timings.map((t) => t.dir)).toEqual(['d0', 'd1', 'd2', 'd3', 'd4']);
        expect(videoOf(now).steps.map((step) => step.removalLevel)).toEqual([0, 1, 2, 3, 4]);
    });
    it('with no card among its pictures it is refused, saying what else can be done; so are too many', () => {
        const video = made();
        expect(() => again(RHYTHM, { ...video, pages: video.pages.map((one) => ({ ...one, tiles: one.tiles.map((t) => ({ ...t, picture: OWN })) })) })).toThrow(NO_CARD_OPENED);
        expect(() => again(RHYTHM, { ...video, steps: Array.from({ length: 65 }, () => ({ page: 0, sym: 0 })) })).toThrow(/up to 64/);
    });
    it('a tune on the stave, which has no cards, cannot be, and says so', () => {
        const picture = (place: StavePlace) => `data:image/png;base64,${place.kind}${place.n}`;
        const video = less(videoOf(compileStave({ title: 'My tune', tune: write(NEW_TUNE, 0, 2, 1), tempo: 80, picture })));
        expect(() => compileAgain({ title: 'My tune', area: 'pitch', set: 'notation', tempo: 80, sound: 'bell', video })).toThrow(/^This video came without its music, so its audio was not made again\.$/);
    });

    describe('its marks go with their cards (KD83)', () => {
        const none = { canonEntries: [-1, -1, -1], canonStarts: [0, 0, 0], canonEnds: [-1, -1, -1], canonLoopStart: -1, canonLoopEnd: -1 };
        const marked = (video: ProjectDraft, round: [number, number], canon: Partial<typeof none> = {}): ProjectDraft => (
            { ...video, round: { start: round[0], end: round[1] }, settings: { ...video.settings, style: { ...video.settings.style, ...none, ...canon } } });
        const marksOf = ({ project }: { readonly project: SaveFile }) => {
            const { canonEntries, canonStarts, canonEnds, canonLoopStart, canonLoopEnd } = project.styleConfig;
            return { round: [project.round.start, project.round.end], canonEntries, canonStarts, canonEnds, canonLoopStart, canonLoopEnd };
        };
        /** Beet, a picture of the teacher's own, Cherry, Pineapple: timed as they are, the picture a cue as well. */
        const withOwn = () => {
            const video = made([page(b, null, c, p)]);
            return { ...video, steps: [video.steps[0], { id: 'o99', page: 0, sym: 1 }, ...video.steps.slice(1)] };
        };

        it('with every cue a card they are where they were', () => {
            const canon = { canonEntries: [2, 3, -1], canonStarts: [1, 0, 0], canonEnds: [3, -1, -1], canonLoopStart: 2, canonLoopEnd: 4 };
            const now = again(RHYTHM, marked(made(), [1, 3], canon));
            expect(marksOf(now)).toEqual({ round: [1, 3], ...canon });
            expect(now.cleared).toEqual([]);
        });
        it('past a picture that is no card, whose cue goes, each stays on its own card', () => {
            const now = again(RHYTHM, marked(withOwn(), [2, 3], { canonEntries: [2, 3, -1], canonLoopStart: 0, canonLoopEnd: 3 }));
            expect(marksOf(now)).toMatchObject({ round: [1, 2], canonEntries: [1, 2, -1], canonLoopStart: 0, canonLoopEnd: 2 });
            expect(now.cleared).toEqual([]);
        });
        it('one on that picture is cleared, never put on a card, and said', () => {
            const now = again(RHYTHM, marked(withOwn(), [0, 1], { canonEntries: [1, 2, -1], canonStarts: [1, 0, 0] }));
            expect(marksOf(now)).toMatchObject({ round: [-1, -1], canonEntries: [-1, 1, -1], canonStarts: [0, 0, 0] });
            expect(now.cleared).toEqual([{ mark: 'round', why: 'removed' }, { mark: 'entry', voice: 2, why: 'removed' }, { mark: 'phrase', voice: 2, why: 'removed' }]);
        });
        it('where nobody has set an order they are places among all the tiles, and follow them into it', () => {
            // Held as Cherry, Beet and read as Beet, Cherry; then Pineapple.
            const video = made([page(b, c, p)]), [one] = video.pages, [beet, cherry, pineapple] = one.tiles;
            const loose: ProjectDraft = { ...video, steps: [], pages: [{ ...one, tiles: [cherry, beet, pineapple] }] };
            expect(marksOf(again(RHYTHM, marked(loose, [1, 2]))).round, 'from Beet to Pineapple').toEqual([0, 2]);
            const crossed = again(RHYTHM, marked(loose, [0, 1]));
            expect(marksOf(crossed).round, 'from Cherry to Beet, which is now before it').toEqual([-1, -1]);
            expect(crossed.cleared).toEqual([{ mark: 'round', why: 'order' }]);
        });
    });
});
