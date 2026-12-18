// The music a board made from cards was made with (format 0.2.1, src/project/resources.ts): what a file may hold
// under `resources`, what is left out, and that a board's project carries it from the compiler to the file and back.
import { describe, expect, it } from 'vitest';
import {
    FORMAT_VERSION, boardResourceOf, buildModel, differences, migrate, parseSave, readResources, resourceProblem,
    serialize, type BoardResource, type Issue,
} from '../../src/project';
import { compileBoard, type BoardPage } from '../../src/teach/compile-board';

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
    ];
    for (const [what, raw, why] of bad) {
        it(`leaves out music that cannot be used (${what}), and says why`, () => {
            expect(resourceProblem(raw)).toMatch(why);
            const issues: Issue[] = [];
            expect(readResources([raw, tune()], issues)).toEqual([tune()]);
            expect(issues).toEqual([expect.objectContaining({ level: 'warning', code: 'resource.invalid', path: 'resources[0]' })]);
        });
    }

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
