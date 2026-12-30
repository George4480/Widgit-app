// The music a board made from cards was made with (format 0.2.1, src/project/resources.ts): what a file may hold
// under `resources`, what is left out, and that a board's project carries it from the compiler to the file and back.
import { describe, expect, it } from 'vitest';
import {
    FORMAT_VERSION, IN_A_KEY, SET_KINDS, boardResourceOf, buildModel, differences, migrate, parseSave, readResources, resourceProblem,
    serialize, type BoardResource, type Issue,
} from '../../src/project';
import { compileBoard, type BoardPage } from '../../src/teach/compile-board';
import { CARD_NOTES, RESOURCE_SETS } from '../../src/teach/resource-sets';

const PIC = 'data:image/png;base64,iVBORw0KGgo';
const tile = (x: number, card: string, beats?: number) => ({ x, y: 100, width: 150, height: 150, picture: `${PIC}${card}`, card, ...(beats ? { beats } : {}) });
const page = (...tiles: ReturnType<typeof tile>[]): BoardPage => ({ width: 794, height: 1123, tiles });

const rhythm = (): BoardResource => ({
    id: 'board', kind: 'rhythm', set: 'rhythm',
    definition: { version: 1, id: 'my-board', title: 'My board', tempo: 40, beatsPerBar: 4, countIn: 2, events: [{ id: 'card-1', beats: 1, onsets: [[0, 1]] }] },
    sound: { instrument: 'woodblock', beat: false },
});
const tune = (): BoardResource => ({
    id: 'board', kind: 'pitch', set: 'pitch',
    definition: { version: 1, id: 'my-board', title: 'My bells', tempo: 50, beatsPerBar: 4, countIn: 4, tonic: 62, events: [{ id: 'card-1', degree: 1, octave: 0, beats: 2 }] },
    sound: { sound: 'xylophone', beat: true },
});

/** A tune written on the stave (Notation's Create): in G, 3/4, with its bells' colours and no pitches. */
const stave = (): BoardResource => ({
    id: 'board', kind: 'pitch', set: 'notation',
    definition: { version: 1, id: 'my-board', title: 'My tune', tempo: 80, beatsPerBar: 3, countIn: 3, tonic: 55, events: [{ id: 'note-1', degree: 3, octave: 0, beats: 1 }, { id: 'note-2', degree: null, octave: 0, beats: 1 }] },
    sound: { sound: 'bell', beat: true },
    stave: { colours: true, names: false },
});

describe('the music a board was made with', () => {
    it('is format 0.2.1', () => {
        expect(FORMAT_VERSION).toBe('0.2.1');
    });

    it('reads a rhythm and a tune as they were written', () => {
        const issues: Issue[] = [];
        expect(readResources([rhythm(), { ...tune(), id: 'other' }], issues)).toEqual([rhythm(), { ...tune(), id: 'other' }]);
        expect(issues).toEqual([]);
    });

    it('keeps only what it knows: a rhythm\'s sound is its instrument, a tune\'s its pitched sound', () => {
        const issues: Issue[] = [];
        const extra = { ...rhythm(), note: 'kept by nobody', sound: { instrument: 'woodblock', sound: 'bell', beat: false, loud: 3 } };
        expect(readResources([extra], issues)).toEqual([rhythm()]);
        const t = { ...tune(), sound: { sound: 'xylophone', instrument: 'clap', beat: true } };
        expect(readResources([t], issues)).toEqual([tune()]);
        expect(issues).toEqual([]);
    });

    const bad: [string, unknown, RegExp][] = [
        ['not a record', 'board', /not a record/],
        ['an id that is not a name', { ...rhythm(), id: 'My Board' }, /id/],
        ['neither a rhythm nor a tune', { ...rhythm(), kind: 'song' }, /neither a rhythm nor a tune/],
        ['no card set', { ...rhythm(), set: '' }, /cards it was made from/],
        ['a rhythm whose music is a tune', { ...rhythm(), definition: tune().definition }, /music is not valid/],
        ['a tempo out of range', { ...rhythm(), definition: { ...rhythm().definition, tempo: 400 } }, /music is not valid \(tempo/],
        ['no sound', { ...rhythm(), sound: undefined }, /how it was played/],
        ['a beat that is not yes or no', { ...rhythm(), sound: { instrument: 'clap', beat: 'yes' } }, /how it was played/],
        ['a tune with no pitched sound', { ...tune(), sound: { instrument: 'clap', beat: true } }, /sound is not named/],
        // KD88: the maker would read the notes of a tune as rhythms, or the rhythms as notes.
        ['a tune said to be made from rhythm cards', { ...tune(), set: 'rhythm' }, /^its music is a tune, but it was made from cards for a rhythm$/],
        ['a tune said to be made from syllables', { ...tune(), set: 'syllables' }, /^its music is a tune, but it was made from cards for a rhythm$/],
        ['a rhythm said to be made from bells', { ...rhythm(), set: 'pitch' }, /^its music is a rhythm, but it was made from cards for a tune$/],
        ['a rhythm said to be made from stave cards', { ...rhythm(), set: 'notation' }, /^its music is a rhythm, but it was made from cards for a tune$/],
        // A tune written on the stave says how its notes are shown, yes or no for each.
        ['a stave look that is not a record', { ...stave(), stave: true }, /^how its stave shows the notes is not given$/],
        ['a stave look that is null', { ...stave(), stave: null }, /^how its stave shows the notes is not given$/],
        ['a stave look with no colours', { ...stave(), stave: { names: true } }, /^how its stave shows the notes is not given$/],
        ['a stave look whose pitches are not yes or no', { ...stave(), stave: { colours: false, names: 'yes' } }, /^how its stave shows the notes is not given$/],
        ['a rhythm on the stave', { ...rhythm(), stave: { colours: false, names: true } }, /^how its stave shows the notes is not given$/],
    ];
    for (const [what, raw, why] of bad) {
        it(`leaves out music that cannot be used (${what}), and says why`, () => {
            expect(resourceProblem(raw)).toMatch(why);
            const issues: Issue[] = [];
            expect(readResources([raw, tune()], issues)).toEqual([tune()]);
            expect(issues).toEqual([expect.objectContaining({ level: 'warning', code: 'resource.invalid', path: 'resources[0]' })]);
        });
    }

    it('a tune written on the stave keeps how its notes are shown, and only that', () => {
        const issues: Issue[] = [];
        expect(resourceProblem(stave())).toBeNull();
        expect(readResources([stave()], issues)).toEqual([stave()]);
        const extra = { ...stave(), stave: { colours: true, names: false, size: 3 } };
        expect(readResources([extra], issues)).toEqual([stave()]);
        // Music made from cards has no stave look, and is read with none.
        expect(readResources([tune()], issues)[0]).not.toHaveProperty('stave');
        expect(issues).toEqual([]);
    });

    it('keeps the first of two pieces of music with one name, and says so', () => {
        const issues: Issue[] = [];
        expect(readResources([rhythm(), tune()], issues)).toEqual([rhythm()]);
        expect(issues.map((i) => i.code)).toEqual(['resource.duplicate']);
    });

    it('leaves out a list that is not a list, and music past the limit', () => {
        const issues: Issue[] = [];
        expect(readResources({ board: rhythm() }, issues)).toBeUndefined();
        expect(readResources(Array.from({ length: 20 }, (_, i) => ({ ...rhythm(), id: `music-${i + 1}` })), issues)).toHaveLength(16);
        expect(issues.map((i) => i.code)).toEqual(['resources.not-list', 'resources.too-many']);
    });

    it('suits the cards it was made from: a rhythm the rhythm cards, a tune the cards held as notes (KD88)', () => {
        // The sets are the ones a board is made from, a rhythm's timed by division and a tune's held.
        expect(Object.keys(SET_KINDS).sort()).toEqual(RESOURCE_SETS.map((s) => s.id).sort());
        for (const s of RESOURCE_SETS) expect(SET_KINDS[s.id], s.id).toBe(s.timing === 'held' ? 'pitch' : 'rhythm');
        for (const [set, kind] of Object.entries(SET_KINDS)) {
            expect(resourceProblem({ ...(kind === 'pitch' ? tune() : rhythm()), set }), set).toBeNull();
            expect(resourceProblem({ ...(kind === 'pitch' ? rhythm() : tune()), set }), set).toMatch(/^its music is a .+, but it was made from cards for a /);
        }
    });

    it('says what can still be done without the music, and what went with it: cards are known by their pictures, their tempo and key by nothing else; a tune written on the stave only by the music (KD88)', () => {
        const said = (raw: unknown) => { const issues: Issue[] = []; readResources([raw], issues); return issues.map((i) => i.message); };
        // The sets whose tune sounds in a key the teacher chooses are the ones whose cards are points of the scale.
        expect(IN_A_KEY).toEqual(RESOURCE_SETS.filter((s) => s.cards.every((c) => Object.hasOwn(CARD_NOTES, c.id))).map((s) => s.id));
        const AGAIN = 'under Audio, on the page in Create that has its cards, and its audio is made again.';
        for (const set of ['syllables', 'rhythm']) {
            expect(said({ ...tune(), set }), set).toEqual(['The music this board was made with could not be used (its music is a tune, but it was made '
                + `from cards for a rhythm), so it was left out, its tempo with it. Change it ${AGAIN}`]);
        }
        for (const set of ['pitch', 'handsigns', 'pitches']) {
            expect(said({ ...rhythm(), set }), set).toEqual(['The music this board was made with could not be used (its music is a rhythm, but it was made '
                + `from cards for a tune), so it was left out, ${set === 'pitches' ? 'its tempo with it. Change it' : 'its tempo and key with it. Change them'} ${AGAIN}`]);
        }
        expect(said({ ...rhythm(), set: 'notation' })).toEqual(['The music this board was made with could not be used (its music is a rhythm, but it was made '
            + 'from cards for a tune), so it was left out, and without it this board\'s audio cannot be made again from its cards.']);
        // Left out for another reason, the same is said of the same cards.
        expect(said({ ...rhythm(), definition: tune().definition })).toEqual([expect.stringMatching(/^The music this board was made with could not be used \(its music is not valid .+\), so it was left out, its tempo with it\. Change it under Audio, .+ made again\.$/)]);
        expect(said({ ...tune(), sound: { beat: true } })).toEqual([expect.stringMatching(/\(its sound is not named\), so it was left out, its tempo and key with it\. Change them under Audio, .+ made again\.$/)]);
        expect(said({ ...stave(), sound: { beat: true } })).toEqual([expect.stringMatching(/\(its sound is not named\), so it was left out, and without it this board's audio cannot be made again from its cards\.$/)]);
        // Of cards this build does not know, or does not name, nothing is promised.
        for (const set of ['wind-chimes', 'constructor', '', undefined]) {
            expect(said({ ...rhythm(), set, definition: tune().definition }), String(set)).toEqual([expect.stringMatching(/\), so it was left out\.$/)]);
        }
        expect(said('board')).toEqual(['The music this board was made with could not be used (it is not a record), so it was left out.']);
    });

    it('made from cards this build does not know, is not checked against them: the maker says where it was made', () => {
        for (const set of ['wind-chimes', 'constructor', 'hasownproperty']) {
            expect(resourceProblem({ ...rhythm(), set }), set).toBeNull();
            expect(resourceProblem({ ...tune(), set }), set).toBeNull();
        }
    });

    it('a board\'s is the one called "board"', () => {
        expect(boardResourceOf([{ ...tune(), id: 'other' }, rhythm()])).toEqual(rhythm());
        expect(boardResourceOf([{ ...tune(), id: 'other' }])).toBeUndefined();
        expect(boardResourceOf(undefined)).toBeUndefined();
    });
});

describe('a board made from cards keeps its music, from the compiler to the file and back', () => {
    it('a rhythm: the cards as events in reading order, the tempo, count-in, instrument and beat', () => {
        const made = compileBoard({
            title: 'My board', set: 'rhythm', pages: [page(tile(400, 'cherry'), tile(100, 'beet'))], tempo: 40, instrument: 'woodblock', countIn: 2, beat: false,
        });
        expect(made.project.version).toBe('0.2.1');
        const [music] = made.project.resources!;
        expect(music).toMatchObject({ id: 'board', kind: 'rhythm', set: 'rhythm', sound: { instrument: 'woodblock', beat: false } });
        expect(music.definition).toMatchObject({ tempo: 40, countIn: 2, events: [{ id: 'card-1', onsets: [[0, 1]] }, { id: 'card-2', onsets: [[0, 1], [1, 2]] }] });
    });

    it('a tune: its key and pitched sound, and each note held as long as its card', () => {
        const made = compileBoard({
            title: 'My bells', area: 'pitch', set: 'pitch', pages: [page(tile(100, 'do', 2), tile(400, 'sol', 1))], tempo: 50, sound: 'xylophone', tonic: 62,
        });
        const [music] = made.project.resources!;
        expect(music).toMatchObject({ kind: 'pitch', set: 'pitch', sound: { sound: 'xylophone', beat: true } });
        expect(music.definition).toMatchObject({ tempo: 50, tonic: 62, events: [{ degree: 1, octave: 0, beats: 2 }, { degree: 5, octave: 0, beats: 1 }] });
    });

    it('every set\'s board is made with music that suits its cards, so it opens with it (KD88)', () => {
        for (const s of RESOURCE_SETS) {
            const held = s.timing === 'held';
            const made = compileBoard({
                title: s.boardTitle, area: held ? 'pitch' : 'rhythm', set: s.id, pages: [page(tile(100, s.cards[0].id, held ? 2 : undefined))], tempo: 60, instrument: 'clap', sound: 'bell',
            });
            const music = boardResourceOf(made.project.resources);
            expect(music, s.id).toMatchObject({ kind: SET_KINDS[s.id], set: s.id });
            expect(resourceProblem(music), s.id).toBeNull();
        }
    });

    it('an unknown pitched sound is recorded as the one the tracks were made with: a bell', () => {
        const made = compileBoard({ title: 'My bells', area: 'pitch', pages: [page(tile(100, 'do', 1))], tempo: 60, sound: 'kazoo' });
        expect(made.project.resources![0].sound).toEqual({ sound: 'bell', beat: true });
        expect(made.project.resources![0].set, 'the area, where no set is given').toBe('pitch');
    });

    it('opens and saves again as the same project, its music included', () => {
        const made = compileBoard({ title: 'My board', set: 'rhythm', pages: [page(tile(100, 'beet'))], tempo: 40, instrument: 'woodblock' });
        const opened = migrate(made.project);
        expect(opened.ok).toBe(true);
        if (!opened.ok) return;
        expect(opened.model.resources).toEqual(made.project.resources);
        const again = serialize(opened.model, { date: '2026-12-18T00:00:00.000Z' });
        expect(differences(again, made.project)).toEqual([]);
    });

    it('a project with no music writes none, and a file of 0.2.0 opens with none', () => {
        const made = compileBoard({ title: 'My board', pages: [page(tile(100, 'beet'))], tempo: 60, instrument: 'clap' });
        const { resources: _music, ...plain } = made.project;
        const parsed = parseSave({ ...plain, version: '0.2.0' });
        expect(parsed.issues).toEqual([]);
        const { model } = buildModel(parsed.draft!);
        expect(model.resources).toBeUndefined();
        expect(serialize(model, { date: '2026-12-18T00:00:00.000Z' })).not.toHaveProperty('resources');
    });
});
