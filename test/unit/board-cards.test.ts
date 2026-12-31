// What a board of cards plays, worked out from what a saved project has of it: which card each tile is, from its picture or
// from the video made of the board (src/teach/board-cards.ts); the music of a board with no video made of it (musicOfBoard,
// src/teach/compile-board.ts); and how it is heard, from the music it was saved with or by the first choices of the Audio
// panel (src/workspace/board-audio.ts). The board's page and the Ensemble page both go by these, so a board is the same
// part of a piece whether its page sends it or its file is brought in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playedOn, withCard, type Cue, type HeldCard } from '../../src/teach/board-cards';
import { BoardError, NO_CARD, compileBoard, musicOfBoard, scheduleOf, type BoardPage, type BoardTile } from '../../src/teach/compile-board';
import { PITCH_RESOURCES, RESOURCE_SETS, RHYTHM_RESOURCES, cardOfEvent, resourceSetFor, type ResourceSet } from '../../src/teach/resource-sets';
import { audioOf, firstChoices, inAKey, keepKey, keptKey, notAsSaved, playedWith, type BoardAudio } from '../../src/workspace/board-audio';

afterEach(() => { vi.unstubAllGlobals(); });

const tile = (id: string, card?: string, beats?: number): BoardTile & { id: string } => ({ id, x: 0, y: 0, width: 150, height: 150, picture: `picture of ${id}`, ...(card ? { card } : {}), ...(beats ? { beats } : {}) });
/** Tiles laid out in rows of four. */
const page = (...tiles: BoardTile[]): BoardPage => ({ width: 794, height: 1123, tiles: tiles.map((t, i) => ({ ...t, x: (i % 4) * 180, y: Math.floor(i / 4) * 180 })) });
const AUDIO: BoardAudio = { tempo: 100, instrument: 'shaker', sound: 'xylophone', beat: false, countIn: 2, tonic: 62 };
/** Some of a set's cards as a board has them: held for different lengths, where they are held. */
const cardsOf = (set: ResourceSet) => set.cards.slice(0, 5).map((c, i) => tile(`t${i + 1}`, c.id, set.timing === 'held' ? (i % 4) + 1 : undefined));

describe('which card a tile is, by the video made of its board', () => {
    const TUNE = musicOfBoard([page(tile('t1', 'do', 2), tile('t2', 'sol', 1), tile('t3', 'do-high', 4), tile('t4', 're', 1))], playedWith(PITCH_RESOURCES, 'Bells', AUDIO));
    const { events } = scheduleOf(TUNE);
    /** The video's cues, one on each of its notes in turn. */
    const CUES: Cue[] = events.map(({ start, end }, i) => ({ tile: `t${i + 1}`, start, end }));
    const DO: HeldCard = { card: 'do', beats: 2 }, SOL: HeldCard = { card: 'sol', beats: 1 }, HIGH: HeldCard = { card: 'do-high', beats: 4 }, RE: HeldCard = { card: 're', beats: 1 };
    const asked = (cues: readonly Cue[], set = PITCH_RESOURCES, music = TUNE) => { const { as, untold } = playedOn(cues, set, music); return { as: Object.fromEntries(as), untold: [...untold] }; };

    it('a cue on a note is that note\'s: its card, and how long it is held', () => {
        expect(asked(CUES)).toEqual({ as: { t1: DO, t2: SOL, t3: HIGH, t4: RE }, untold: [] });
    });
    it('a rhythm\'s card has no length of its own', () => {
        const music = musicOfBoard([page(tile('t1', 'beet'), tile('t2', 'shh'))], playedWith(RHYTHM_RESOURCES, 'Fruit', AUDIO)), { events: its } = scheduleOf(music);
        expect(asked(its.map(({ start, end }, i) => ({ tile: `t${i + 1}`, start, end })), RHYTHM_RESOURCES, music)).toEqual({ as: { t1: { card: 'beet' }, t2: { card: 'shh' } }, untold: [] });
    });
    it('two cues that have changed places by their times: the card on a tile is the one whose note is heard on it', () => {
        const [one, two, three, four] = CUES;
        expect(asked([{ ...two, tile: 't1' }, { ...one, tile: 't2' }, three, four])).toEqual({ as: { t1: SOL, t2: DO, t3: HIGH, t4: RE }, untold: [] });
    });
    it('a cue moved off its note, with as many cues as notes: they are the notes in their order', () => {
        const moved = CUES.map((cue, i) => (i === 2 ? { ...cue, start: cue.start + 0.2 } : cue));
        expect(asked(moved)).toEqual({ as: { t1: DO, t2: SOL, t3: HIGH, t4: RE }, untold: [] });
        // All of them tapped again by hand, a little late each.
        expect(asked(CUES.map((cue, i) => ({ ...cue, start: cue.start + 0.03 * (i + 1), end: cue.end + 0.03 * (i + 1) }))).as).toEqual({ t1: DO, t2: SOL, t3: HIGH, t4: RE });
    });
    it('a cue moved off its note, and another taken out: which it is cannot be told, and the others are known', () => {
        const moved = CUES.filter((_, i) => i !== 1).map((cue) => (cue.tile === 't3' ? { ...cue, start: cue.start + 0.2 } : cue));
        expect(asked(moved)).toEqual({ as: { t1: DO, t4: RE }, untold: ['t3'] });
    });
    it('a cue moved off its note, and the last one taken out: with fewer cues than notes their order says nothing', () => {
        // The others are each on the note they stand by, so it is by their number alone that the order is not theirs.
        const moved = CUES.slice(0, 3).map((cue, i) => (i === 1 ? { ...cue, start: cue.start + 0.2 } : cue));
        expect(asked(moved)).toEqual({ as: { t1: DO, t3: HIGH }, untold: ['t2'] });
    });
    it('a step taken out in See Song leaves the others as they were, and nothing untold', () => {
        expect(asked(CUES.filter((_, i) => i !== 1))).toEqual({ as: { t1: DO, t3: HIGH, t4: RE }, untold: [] });
    });
    it('a step put in in See Song plays none of the notes, since each of them has its cue: it is no card, and that is known', () => {
        const last = CUES[3].end;
        expect(asked([...CUES, { tile: 't5', start: last + 1, end: last + 2 }])).toEqual({ as: { t1: DO, t2: SOL, t3: HIGH, t4: RE }, untold: [] });
    });
    it('a tile played twice is the first of the two', () => {
        expect(asked(CUES.map((cue, i) => (i === 3 ? { ...cue, tile: 't1' } : cue))).as).toEqual({ t1: DO, t2: SOL, t3: HIGH });
    });
    it('a step that was never timed is no cue', () => {
        expect(asked([...CUES, { tile: 't9', start: 0, end: 0 }])).toEqual({ as: { t1: DO, t2: SOL, t3: HIGH, t4: RE }, untold: [] });
        expect(asked(CUES.map((cue) => ({ ...cue, start: 0, end: 0 })))).toEqual({ as: {}, untold: [] });
    });
});

describe('a tile as the compiler takes it', () => {
    const known = (picture: string): HeldCard | undefined => (({ 'picture of t1': { card: 'mi', beats: 3 }, 'picture of t2': { card: 'hand-mi', beats: 2 } }) as Record<string, HeldCard>)[picture];
    const played = new Map<string, HeldCard>([['t1', { card: 'do', beats: 1 }], ['t2', { card: 'do', beats: 1 }], ['t3', { card: 'sol', beats: 4 }], ['t4', { card: 'beet' }]]);
    const taken = (t: BoardTile & { id?: string }) => { const { card, beats } = withCard(t, PITCH_RESOURCES, known, played); return [card, beats]; };

    it('is the card its picture is, whatever the video plays on it', () => { expect(taken(tile('t1'))).toEqual(['mi', 3]); });
    it('is no card of this set\'s where its picture is another set\'s', () => { expect(taken(tile('t2'))).toEqual([undefined, undefined]); });
    it('is the card the video plays on it where its picture is none, or it has no picture', () => {
        expect(taken(tile('t3'))).toEqual(['sol', 4]);
        expect(taken({ ...tile('t3'), picture: undefined })).toEqual(['sol', 4]);
    });
    it('is left as it is where neither says, or the video plays another set\'s card there', () => {
        for (const t of [tile('t5'), tile('t4'), { ...tile('t5'), id: undefined }]) expect(withCard(t, PITCH_RESOURCES, known, played)).toBe(t);
    });
});

describe('the music of a board with no video made of it', () => {
    for (const set of RESOURCE_SETS) {
        it(`${set.kind}: the same as the video made of it keeps, over two pages and in reading order`, () => {
            const [one, two, three, four, five] = cardsOf(set), own = tile('own'), input = playedWith(set, set.boardTitle, AUDIO);
            // The second row's first card is given before the first row's last.
            const first = page(one, two, own, three, four), pages = [{ ...first, tiles: [first.tiles[4], ...first.tiles.slice(0, 4)] }, page(five)];
            const music = musicOfBoard(pages, input);
            expect(music).toEqual(compileBoard({ ...input, pages }).project.resources![0]);
            expect(music.definition.events.map((e) => cardOfEvent(set, e))).toEqual([one, two, three, four, five].map((t) => t.card));
            // And only where the cards lie, and which they are, goes into it.
            expect(musicOfBoard(pages.map((p) => ({ tiles: p.tiles.map(({ x, y, width, height, card, beats }) => ({ x, y, width, height, card, beats })) })), input)).toEqual(music);
        });
    }
    it('there is none where there is no card, and why is said as it is of a video', () => {
        const input = playedWith(PITCH_RESOURCES, 'Bells', AUDIO);
        for (const [pages, why] of [[[page()], 'Put at least one card on the board first.'], [[], 'Put at least one card on the board first.'], [[page(tile('own'))], NO_CARD]] as const) {
            expect(() => musicOfBoard(pages, input)).toThrow(new BoardError(why));
            expect(() => compileBoard({ ...input, pages })).toThrow(new BoardError(why));
        }
    });
});

describe('how a board is heard', () => {
    const musicWith = (set: ResourceSet, audio: BoardAudio) => musicOfBoard([page(...cardsOf(set))], playedWith(set, set.boardTitle, audio));

    for (const set of RESOURCE_SETS) {
        it(`${set.kind}: what was chosen for it is what the music it was saved with says`, () => {
            const held = set.timing === 'held', first = firstChoices();
            expect(audioOf(set, musicWith(set, AUDIO), first)).toEqual({
                tempo: 100, beat: false, countIn: 2,
                // Of the three that not every kind of card has, what the music does not say is as it was.
                instrument: held ? first.instrument : 'shaker', sound: held ? 'xylophone' : first.sound, tonic: inAKey(set) ? 62 : first.tonic,
            });
        });
    }
    it('only bells and hand signs are in a key: the others are a rhythm, or written pitches', () => {
        expect(RESOURCE_SETS.filter(inAKey).map((s) => s.id)).toEqual(['pitch', 'handsigns']);
        for (const set of RESOURCE_SETS) expect('tonic' in playedWith(set, 'A board', AUDIO), set.id).toBe(inAKey(set));
        expect(musicWith(resourceSetFor('pitches')!, AUDIO)).toEqual(musicWith(resourceSetFor('pitches')!, { ...AUDIO, tonic: 65 }));
    });
    it('a sound this version does not have is the first choice, and a key it does not offer is the one chosen now', () => {
        const drum = musicWith(RHYTHM_RESOURCES, AUDIO), bells = musicWith(PITCH_RESOURCES, AUDIO), now = { ...firstChoices(), tonic: 65 };
        expect(audioOf(RHYTHM_RESOURCES, { ...drum, sound: { ...drum.sound, instrument: 'cowbell' } }, now).instrument).toBe(firstChoices().instrument);
        expect(audioOf(PITCH_RESOURCES, { ...bells, sound: { ...bells.sound, sound: 'harp' } }, now).sound).toBe(firstChoices().sound);
        expect(audioOf(PITCH_RESOURCES, { ...bells, definition: { ...bells.definition, tonic: 40 } as typeof bells.definition }, now).tonic).toBe(65);
        expect(audioOf(PITCH_RESOURCES, bells, now).tonic).toBe(62);
    });
    it('what is not heard here as the file says can be told: that its key is another here, and its sound\'s name here where the file\'s is not one this version has', () => {
        const drum = musicWith(RHYTHM_RESOURCES, AUDIO), bells = musicWith(PITCH_RESOURCES, AUDIO), now = { ...firstChoices(), tonic: 65 };
        const told = (set: ResourceSet, music: typeof drum) => notAsSaved(set, music, audioOf(set, music, now));
        // As the file says it: there is nothing to tell.
        expect(told(RHYTHM_RESOURCES, drum)).toEqual({ key: false });
        expect(told(PITCH_RESOURCES, bells)).toEqual({ key: false });
        expect(told(RHYTHM_RESOURCES, { ...drum, sound: { ...drum.sound, instrument: 'cowbell' } })).toEqual({ key: false, sound: 'Clap' });
        expect(told(PITCH_RESOURCES, { ...bells, sound: { ...bells.sound, sound: 'harp' } })).toEqual({ key: false, sound: 'Bell' });
        expect(told(PITCH_RESOURCES, { ...bells, definition: { ...bells.definition, tonic: 67 } as typeof bells.definition })).toEqual({ key: true });
        expect(told(PITCH_RESOURCES, { ...bells, definition: { ...bells.definition, tonic: 67 } as typeof bells.definition, sound: { ...bells.sound, sound: 'harp' } })).toEqual({ key: true, sound: 'Bell' });
        // Written pitches take no key, whatever a file says of one.
        const written = resourceSetFor('pitches')!, pitches = musicWith(written, AUDIO);
        expect(told(written, { ...pitches, definition: { ...pitches.definition, tonic: 67 } as typeof pitches.definition })).toEqual({ key: false });
    });
    it('the first choices: 80 beats a minute, four beats counted in, the steady beat, and the key last chosen on this device', () => {
        const kept = new Map<string, string>();
        vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
        expect(firstChoices()).toEqual({ tempo: 80, instrument: 'clap', sound: 'bell', beat: true, countIn: 4, tonic: 60 });
        keepKey(62);
        expect([keptKey(), firstChoices().tonic]).toEqual([62, 62]);
        for (const wrong of ['', 'D', '12', '62.5', '67']) { kept.set([...kept.keys()][0], wrong); expect(keptKey(), wrong).toBe(60); }
        // A browser that keeps nothing (private browsing).
        vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
        expect(() => keepKey(62)).not.toThrow();
        expect(keptKey()).toBe(60);
    });
});
