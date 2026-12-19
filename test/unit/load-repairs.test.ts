// Every repair made while a file opens is said (KD76, KD79): a value the file held that the loader changed or left out
// comes back as a warning naming what it was and what it is now, so the load report can tell a teacher what survived.
// A value the file does not hold, or holds as the app would have written it, is said nowhere. Pure: no browser.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildModel, LEGACY_SCAFFOLD_DEFAULTS, LEGACY_STYLE_DEFAULTS, migrate, normalizeScaffold, normalizeStyle, parseSave, serialize, songLength, toDraft, upgrade,
    type Issue, type MigrateResult, type ProjectModel,
} from '../../src/project';
import { LIMITS } from '../../src/project/limits';
import { cuesNamed } from '../../src/project/parse';
import { canonOnSong, offSongNote, type CanonMarks } from '../../src/project/marks';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
/** The 0.1.0 micro project: 16 tiles on one page, four of them in its reading order, each timed. */
const micro = (): any => clone(readJson(path.join(ROOT, 'test/fixtures/formats/0.1.0/micro.json')));
const DATE = '2026-01-01T00:00:00.000Z';
/** The same project as this version writes it: steps and timings carry ids. */
const micro02 = (): any => clone(serialize(ok(micro()).model, { date: DATE }));

function ok(raw: unknown): Extract<MigrateResult, { ok: true }> {
    const r = migrate(raw);
    if (!r.ok) throw new Error('refused: ' + r.issues.map((i) => i.code).join(', '));
    return r;
}
const said = (issues: readonly Issue[], code: string) => issues.filter((i) => i.code === code);
const timed = (m: ProjectModel) => m.sequence.map((o) => o.timing !== undefined);

describe('settings a file holds that the loader changes are said', () => {
    type Case = { name: string; saved: Record<string, unknown>; path: string; message: RegExp; check?: (s: any) => void };
    const style: Case[] = [
        { name: 'canon switch that is not on or off', saved: { canonEnabled: 'yes' }, path: 'styleConfig.canonEnabled', message: /^Whether the canon is on could not be read, so it is off\.$/, check: (s) => expect(s.canonEnabled).toBe(false) },
        { name: 'canon entries that are not a list, with the canon on', saved: { canonEnabled: true, canonEntries: 'x' }, path: 'styleConfig.canonEntries', message: /cleared: its voices are left out until you pick their entries again/, check: (s) => expect(s.canonEntries).toEqual([-1, -1, -1]) },
        { name: 'canon entries that are not a list, with the canon off', saved: { canonEntries: 5 }, path: 'styleConfig.canonEntries', message: /set to their defaults/, check: (s) => expect(s.canonEntries).toEqual([2, 4, 6]) },
        { name: 'round voices out of range', saved: { roundVoices: 7 }, path: 'styleConfig.roundVoices', message: /^The round's number of voices \(7\) is not one the app has \(2 to 3\), so it is 3\.$/, check: (s) => expect(s.roundVoices).toBe(3) },
        { name: 'canon voices that are not a number', saved: { canonVoices: 'four' }, path: 'styleConfig.canonVoices', message: /^The canon's number of voices could not be read, so it is 2\.$/, check: (s) => expect(s.canonVoices).toBe(2) },
        { name: 'phrase switch that is not on or off', saved: { canonPhrasesEnabled: 1 }, path: 'styleConfig.canonPhrasesEnabled', message: /every voice sings the whole line/, check: (s) => expect(s.canonPhrasesEnabled).toBe(false) },
        { name: 'phrases that are not lists, with phrases on', saved: { canonPhrasesEnabled: true, canonStarts: [3, 0, 0], canonEnds: 'x' }, path: 'styleConfig.canonStarts', message: /^The canon voices' phrases could not be read, so every voice sings the whole line\.$/, check: (s) => expect([s.canonStarts, s.canonEnds]).toEqual([[0, 0, 0], [-1, -1, -1]]) },
        { name: 'unison ending that is not on or off', saved: { canonUnisonFinish: 'on' }, path: 'styleConfig.canonUnisonFinish', message: /unison ending could not be read, so it is off/, check: (s) => expect(s.canonUnisonFinish).toBe(false) },
        { name: 'ending-loop repeats that are not a count', saved: { canonLoopRepeats: -2 }, path: 'styleConfig.canonLoopRepeats', message: /^How many times the canon's ending loop repeats could not be read, so it is Auto\.$/, check: (s) => expect(s.canonLoopRepeats).toBe(0) },
        { name: 'reduce animation that is not one of its three values', saved: { reduceAnimation: 'always' }, path: 'styleConfig.reduceAnimation', message: /follows the device's setting/, check: (s) => expect('reduceAnimation' in s).toBe(false) },
        { name: 'a presentation mode this version does not have', saved: { presentationMode: 'hologram' }, path: 'styleConfig.presentationMode', message: /^The presentation mode \("hologram"\) is not one this version has, so it is Conveyor\.$/, check: (s) => expect(s.presentationMode).toBe('conveyor') },
    ];
    it.each(style)('style: $name', ({ saved, path: where, message, check }) => {
        const issues: Issue[] = [];
        const s = normalizeStyle(saved, issues);
        expect(issues.map((i) => [i.level, i.code, i.path])).toEqual([['warning', 'settings.value', where]]);
        expect(issues[0].message).toMatch(message);
        check?.(s);
    });

    const scaffold: Case[] = [
        { name: 'stages switch that is not on or off', saved: { enabled: 'yes' }, path: 'scaffold.enabled', message: /^Whether the stages are on could not be read, so they are on\.$/, check: (s) => expect(s.enabled).toBe(true) },
        { name: 'a number of stages out of range', saved: { levelCount: 9 }, path: 'scaffold.levelCount', message: /^The number of stages \(9\) is not one the app has \(1 to 6\), so it is 6\.$/, check: (s) => expect(s.levelCount).toBe(6) },
        { name: 'an export choice it does not know', saved: { exportMode: 'zip' }, path: 'scaffold.exportMode', message: /each stage is exported as its own video/, check: (s) => expect(s.exportMode).toBe('single') },
        { name: 'stage choices that are not a list', saved: { levelModes: 'word' }, path: 'scaffold.levelModes', message: /every stage blanks its tiles, as older versions did/, check: (s) => expect(s.levelModes).toEqual(Array(6).fill('blank')) },
        { name: 'one stage choice it does not know', saved: { levelModes: ['symbol', 'sparkle', 'blank'] }, path: 'scaffold.levelModes', message: /^What stage 2 shows could not be read, so it blanks its tiles\.$/, check: (s) => expect(s.levelModes[1]).toBe('blank') },
        { name: 'two stage choices it does not know', saved: { levelModes: [7, 'word', 'sparkle'] }, path: 'scaffold.levelModes', message: /^What stages 1 and 3 show could not be read, so they blank their tiles\.$/ },
        { name: 'a word strip wider than the app has', saved: { wordBand: 0.8 }, path: 'scaffold.wordBand', message: /^The word strip \(80% of a tile\) is outside the 15% to 50% the app has, so it is 50%\.$/, check: (s) => expect(s.wordBand).toBe(0.5) },
        { name: 'a word strip that is not a number', saved: { wordBand: 'wide' }, path: 'scaffold.wordBand', message: /^The word strip could not be read, so it is 30% of a tile\.$/, check: (s) => expect(s.wordBand).toBe(0.3) },
    ];
    it.each(scaffold)('stages: $name', ({ saved, path: where, message, check }) => {
        const issues: Issue[] = [];
        const s = normalizeScaffold({ ...clone(LEGACY_SCAFFOLD_DEFAULTS), ...saved }, issues);
        expect(issues.map((i) => [i.level, i.code, i.path])).toEqual([['warning', 'settings.value', where]]);
        expect(issues[0].message).toMatch(message);
        check?.(s);
    });

    it('says stage settings that are not a record were reset', () => {
        const issues: Issue[] = [];
        expect(normalizeScaffold('x', issues)).toEqual(normalizeScaffold(undefined));
        expect(issues.map((i) => i.code)).toEqual(['settings.scaffold']);
    });

    it('says nothing for settings as the app writes them, or that a file does not hold, or holds as null', () => {
        const issues: Issue[] = [];
        normalizeStyle(clone(LEGACY_STYLE_DEFAULTS), issues);
        normalizeStyle({}, issues);
        normalizeStyle({ canonEnabled: null, canonEntries: null, roundVoices: null, presentationMode: null, reduceAnimation: null, canonLoopRepeats: null }, issues);
        normalizeScaffold(clone(LEGACY_SCAFFOLD_DEFAULTS), issues);
        normalizeScaffold(undefined, issues);
        normalizeScaffold({ enabled: null, levelCount: null, wordBand: null, exportMode: null, levelModes: ['symbol', null] }, issues);
        normalizeStyle({ roundVoices: 3, canonVoices: 4, canonEntries: [3, 6, 9], presentationMode: 'nowNext', reduceAnimation: 'on' }, issues);
        normalizeScaffold({ levelCount: 6, wordBand: 0.15, exportMode: 'progressive', levelModes: ['word', 'symbol'] }, issues);
        expect(issues).toEqual([]);
    });
});

describe('repairs to the project itself are said, by the cue a person would count, leading with what it is now', () => {
    it('names cues as a person counts them, from 1, to begin a sentence', () => {
        expect(cuesNamed([2])).toBe('Cue 2');
        expect(cuesNamed([2, 5])).toBe('Cues 2 and 5');
        expect(cuesNamed([2, 5, 9])).toBe('Cues 2, 5 and 9');
        expect(cuesNamed([1, 2, 3, 4, 5, 6, 7, 8])).toBe('Cues 1, 2, 3, 4, 5, 6 and 2 more');
    });

    it('a recorded timing that cannot be read: the cue is untimed, and said in the owner\'s words (KD79)', () => {
        const f = micro();
        f.timings[1] = { st: '2.5', et: '4', dir: '' };
        const r = ok(f);
        expect(timed(r.model)).toEqual([true, false, true, true]);
        expect(said(r.issues, 'timings.unreadable').map((i) => i.message)).toEqual(['Cue 2 is now untimed: its recorded timing could not be read.']);
    });

    it('a timing with one time unreadable is not half kept (a start with no end is no timing)', () => {
        const f = micro();
        f.timings[0] = { st: 1, et: 'x', dir: '' };
        f.timings[3] = { st: null, et: 7, dir: '' };
        const r = ok(f);
        expect(timed(r.model)).toEqual([false, true, true, false]);
        expect(said(r.issues, 'timings.unreadable')[0].message).toBe('Cues 1 and 4 are now untimed: their recorded timings could not be read.');
    });

    it('pairs by id in the current format, and still counts the cue a person sees', () => {
        const f = micro02();
        expect(f.timings.every((t: any) => typeof t.id === 'string')).toBe(true);
        f.timings.reverse();                       // listed in another order: paired by id, not by place
        f.timings.find((t: any) => t.id === f.globalSequence[2].id).et = 'later';
        const r = ok(f);
        expect(timed(r.model)).toEqual([true, true, false, true]);
        expect(said(r.issues, 'timings.unreadable')[0].message).toMatch(/^Cue 3 is now untimed/);
    });

    it('counts only the cues that are kept: a cue left out is said once, with its timing', () => {
        const f = micro();
        f.globalSequence.splice(1, 0, { page: 0, sym: 99 });
        f.timings.splice(1, 0, { st: 'x', et: 'y', dir: '' });
        f.timings[3] = { st: 'x', et: 4, dir: '' };    // the third kept cue
        const r = ok(f);
        expect(said(r.issues, 'sequence.invalid-steps').map((i) => i.message))
            .toEqual(['A cue was left out, with its recorded timing: it pointed at a tile that does not exist.']);
        expect(said(r.issues, 'timings.unreadable').map((i) => i.message)).toEqual(['Cue 3 is now untimed: its recorded timing could not be read.']);
        const two = micro();
        two.globalSequence.push({ page: 0, sym: 99 }, { page: 7, sym: 0 });
        expect(said(ok(two).issues, 'sequence.invalid-steps').map((i) => i.message))
            .toEqual(['2 cues were left out, with their recorded timings: they pointed at tiles that do not exist.']);
    });

    it('a musical direction that cannot be read is left out, the timing kept, and said', () => {
        const f = micro();
        f.timings[2].dir = 4;
        const r = ok(f);
        expect(r.model.sequence[2].timing).toEqual({ start: 4, end: 5.5, direction: '' });
        expect(said(r.issues, 'timings.direction').map((i) => i.message)).toEqual(['Cue 3 now has no musical direction: the one recorded could not be read.']);
        f.timings[0].dir = ['loud'];
        expect(said(ok(f).issues, 'timings.direction').map((i) => i.message))
            .toEqual(['Cues 1 and 3 now have no musical direction: the ones recorded could not be read.']);
    });

    it('a stage that cannot be read: the cue shows at every stage, and said', () => {
        const f = micro();
        f.globalSequence[1].removalLevel = 'two';
        f.globalSequence[3].removalLevel = {};
        const r = ok(f);
        expect(r.model.sequence.map((o) => o.removalLevel ?? 0)).toEqual([0, 0, 2, 0]);
        expect(said(r.issues, 'steps.stage').map((i) => i.message)).toEqual(['Cues 2 and 4 now show at every stage: their stages could not be read.']);
        const one = micro();
        one.globalSequence[1].removalLevel = 'two';
        expect(said(ok(one).issues, 'steps.stage').map((i) => i.message)).toEqual(['Cue 2 now shows at every stage: its stage could not be read.']);
    });

    it('timings past the last cue of the reading order are left out, and said', () => {
        const f = micro();
        f.timings.push({ st: 9, et: 10, dir: '' });
        const r = ok(f);
        expect(r.model.sequence).toHaveLength(4);
        expect(said(r.issues, 'timings.extra').map((i) => i.message)).toEqual(["A recorded timing comes after the song's last cue, and was left out."]);
        f.timings.push({ st: 10, et: 11, dir: '' }, { st: 11, et: 12, dir: '' });
        expect(said(ok(f).issues, 'timings.extra').map((i) => i.message)).toEqual(["3 recorded timings come after the song's last cue, and were left out."]);
    });

    it('a project built from its parts says a cue on no tile, and ids it could not use, in cues', () => {
        // The parser leaves such a cue out before (above); a project put together another way is checked again.
        const draft = toDraft(ok(micro()).model);
        draft.steps.splice(1, 0, { page: 0, sym: 99 });
        expect(said(buildModel(draft).issues, 'sequence.dangling').map((i) => i.message))
            .toEqual(['Cue 2 was left out: it pointed at a tile that does not exist.']);
        const f = micro02();
        f.globalSequence[0].id = 'banana';
        expect(said(ok(f).issues, 'ids.occurrences').map((i) => i.message))
            .toEqual(['The cue ids in this file could not be used and have been reassigned.']);
    });

    it('a reading order too long to open is refused, in cues', () => {
        const f = micro();
        f.globalSequence = Array.from({ length: LIMITS.steps + 1 }, () => ({ page: 0, sym: 0 }));
        const r = migrate(f);
        expect(r.ok).toBe(false);
        expect(said(r.issues, 'sequence.too-long').map((i) => i.message)).toEqual([`The reading order has more than ${LIMITS.steps} cues.`]);
    });

    it('a round loop end past the last cue is cleared, and said by the cue a person counts', () => {
        const f = micro();
        f.round = { start: 1, end: 4 };            // a place in the file, from 0: the fifth cue of four
        const r = ok(f);
        expect(r.model.round).toEqual({ start: r.model.sequence[1].id, end: null });
        expect(said(r.issues, 'round.range').map((i) => i.message)).toEqual(["The round loop's end was on cue 5, but the song has 4 cues, so it was cleared."]);
        f.round = { start: -3, end: 2 };
        expect(said(ok(f).issues, 'round.range').map((i) => i.message)).toEqual(["The round loop's start could not be read, so it was cleared."]);
        f.pages[0].symbols = [];                   // no tiles: a song with no cues
        f.globalSequence = [];
        f.timings = [];
        f.round = { start: 0, end: -1 };
        expect(said(ok(f).issues, 'round.range').map((i) => i.message)).toEqual(["The round loop's start was on cue 1, but the song has no cues, so it was cleared."]);
    });

    it('a round loop with an end that cannot be read is cleared whole, and said', () => {
        const f = micro();
        f.round = { start: 1, end: 'x' };
        const r = ok(f);
        expect(r.model.round).toEqual({ start: null, end: null });
        expect(said(r.issues, 'round.invalid').map((i) => i.message)).toEqual(['The round loop could not be read, so it was cleared.']);
        // A loop the file does not hold, holds as null, or holds as "not set" is nothing to say.
        for (const round of [undefined, null, { start: -1, end: -1 }]) {
            const g = micro();
            g.round = round;
            expect(said(ok(g).issues, 'round.invalid')).toEqual([]);
        }
    });

    it('an older page order that cannot be read, or names tiles the page lacks, is said', () => {
        const unread = micro();
        delete unread.globalSequence;
        unread.pages[0].sequence = 'x';
        expect(said(ok(unread).issues, 'sequence.legacy-invalid').map((i) => i.message))
            .toEqual(["Page 1's reading order (from an older version) could not be read, so its tiles play in page order."]);

        const missing = micro();
        delete missing.globalSequence;
        missing.pages[0].sequence = [0, 1, 40, 2, 41];
        const r = ok(missing);
        expect(said(r.issues, 'sequence.legacy-invalid').map((i) => i.message))
            .toEqual(["Page 1's reading order (from an older version) named 2 tiles the page does not have; they were left out."]);
    });

    it('timings past the end of an older page order are said', () => {
        const f = micro();
        delete f.globalSequence;
        f.pages[0].sequence = [0, 1];
        const r = ok(f);
        expect(timed(r.model).slice(0, 2)).toEqual([true, true]);
        expect(said(r.issues, 'timings.extra').map((i) => i.message)).toEqual(["2 recorded timings come after the song's last cue, and were left out."]);
    });

    it('a track record, a title, a kind of project or file names that cannot be read are said', () => {
        const f = micro02();
        f.audio = { full: 'not-an-asset', backing: 7 };
        f.songTitle = 12;
        f.mode = ['board'];
        f.sourceFiles.imageNames = ['a.png', 3];
        const r = ok(f);
        expect(said(r.issues, 'audio.invalid').map((i) => i.path)).toEqual(['audio.full', 'audio.backing']);
        expect(said(r.issues, 'title.invalid')).toHaveLength(1);
        expect(r.model.title).toBe('');
        expect(said(r.issues, 'mode.invalid')).toHaveLength(1);
        expect(r.model.mode).toBe('karaoke');
        expect(said(r.issues, 'names.invalid')).toHaveLength(1);
        expect(r.model.names.imageNames).toEqual(['a.png']);
    });

    it('says nothing about a file that is sound', () => {
        for (const raw of [micro(), micro02()]) expect(parseSave(raw).issues.filter((i) => i.level === 'warning' && i.code !== 'sequence.legacy')).toEqual([]);
    });
});

describe("the canon's marks are checked against the song as a file opens (KD76)", () => {
    const marks = (m: Partial<CanonMarks> = {}): CanonMarks => ({ entries: [2, 4, 6], starts: [0, 0, 0], ends: [-1, -1, -1], loopStart: -1, loopEnd: -1, ...m });
    const ON = { on: true, voices: 4, phrasesOn: true };

    it('clears an entry past the last tile, on the first tile, or not a tile number, never moving it', () => {
        // Tile 17 of a 16-tile song: one past the last.
        const { marks: out, cleared } = canonOnSong(marks({ entries: [0, 16, 2.5 as number] }), ON, 16);
        expect(out.entries).toEqual([-1, -1, -1]);
        expect(cleared).toEqual([
            { mark: 'entry', voice: 2, at: 0, why: 'first' },
            { mark: 'entry', voice: 3, at: 16, why: 'past' },
            { mark: 'entry', voice: 4, at: 2.5, why: 'unreadable' },
        ]);
    });

    it('leaves an entry on a tile, and no entry (below 0), as the app reads them', () => {
        // Any number below 0 is no entry to the app, a whole one or not; 15 is the last tile.
        const r = canonOnSong(marks({ entries: [-2.5, 3, 15] }), ON, 16);
        expect(r.marks.entries).toEqual([-2.5, 3, 15]);
        expect(r.cleared).toEqual([]);
    });

    it('leaves the order of entries on tiles to the app, as an edit does', () => {
        expect(canonOnSong(marks({ entries: [9, 4, 12] }), ON, 16).cleared).toEqual([]);
    });

    it('checks only the marks in use: not with the canon off, not past its voices, phrases only when each voice has its own', () => {
        const far = marks({ entries: [20, 21, 22], starts: [20, 20, 20], ends: [30, 30, 30], loopStart: 40, loopEnd: 41 });
        expect(canonOnSong(far, { ...ON, on: false }, 16).cleared).toEqual([]);
        expect(canonOnSong(far, { on: true, voices: 2, phrasesOn: false }, 16).cleared.map((c) => c.mark === 'entry' ? c.voice : c.mark))
            .toEqual([2, 'loop']);
        expect(canonOnSong(far, { on: true, voices: 3, phrasesOn: true }, 16).cleared.filter((c) => c.mark === 'phrase').map((c) => (c as { voice: number }).voice))
            .toEqual([2, 3]);
    });

    it('clears a phrase past the last tile, back to front, or unreadable, to the whole line', () => {
        const r = canonOnSong(marks({ starts: [3, 8, 'x' as unknown as number], ends: [16, 5, -1] }), ON, 16);
        expect([r.marks.starts, r.marks.ends]).toEqual([[0, 0, 0], [-1, -1, -1]]);
        expect(r.cleared).toEqual([
            { mark: 'phrase', voice: 2, why: 'past' },
            { mark: 'phrase', voice: 3, why: 'order' },
            { mark: 'phrase', voice: 4, why: 'unreadable' },
        ]);
        // From the first tile (0 or below) and to the end (-1 or below) are the whole line's ends, not marks to check.
        expect(canonOnSong(marks({ starts: [0, -1, 2], ends: [-1, -3, 15] }), ON, 16).cleared).toEqual([]);
    });

    it('clears an ending loop past the last tile, back to front, or unreadable; no loop is nothing to check', () => {
        expect(canonOnSong(marks({ loopStart: 14, loopEnd: 16 }), ON, 16).cleared).toEqual([{ mark: 'loop', why: 'past' }]);
        expect(canonOnSong(marks({ loopStart: 9, loopEnd: 4 }), ON, 16).cleared).toEqual([{ mark: 'loop', why: 'order' }]);
        expect(canonOnSong(marks({ loopStart: 'a' as unknown as number, loopEnd: 4 }), ON, 16).cleared).toEqual([{ mark: 'loop', why: 'unreadable' }]);
        const cleared = canonOnSong(marks({ loopStart: 14, loopEnd: 16 }), ON, 16).marks;
        expect([cleared.loopStart, cleared.loopEnd]).toEqual([-1, -1]);
        for (const [loopStart, loopEnd] of [[-1, -1], [-1, 30], [12, -1], [12, 15]]) {
            expect(canonOnSong(marks({ loopStart, loopEnd }), ON, 16).cleared).toEqual([]);
        }
    });

    it('says what it cleared, by the cue a person counts, and that the voice is left out until its entry is picked again', () => {
        expect(offSongNote({ mark: 'entry', voice: 3, at: 20, why: 'past' }, 16))
            .toBe("Voice 3's entry was on cue 21, but the song has 16 cues, so it was cleared. Voice 3 is left out of the canon until you pick its entry again.");
        expect(offSongNote({ mark: 'entry', voice: 2, at: 0, why: 'first' }, 16)).toMatch(/^Voice 2's entry was on the first cue, where the leader starts, so it was cleared\./);
        expect(offSongNote({ mark: 'entry', voice: 4, at: 'x', why: 'unreadable' }, 16)).toMatch(/^Voice 4's entry could not be read, so it was cleared\./);
        expect(offSongNote({ mark: 'phrase', voice: 2, why: 'past' }, 1)).toBe("Voice 2's phrase reached past the song's last cue (cue 1), so it was cleared, and Voice 2 sings the whole line.");
        expect(offSongNote({ mark: 'loop', why: 'order' }, 16)).toBe("The canon's ending loop ended before it began, so it was cleared.");
        // A song with no cues has no last cue to reach past.
        expect(offSongNote({ mark: 'entry', voice: 2, at: 3, why: 'past' }, 0)).toMatch(/^Voice 2's entry was on cue 4, but the song has no cues, so it was cleared\./);
        expect(offSongNote({ mark: 'loop', why: 'past' }, 0)).toBe("The canon's ending loop was set, but the song has no cues, so it was cleared.");
    });

    /** micro (four steps) with its canon on, three voices and each its own phrase. */
    const canonFile = (style: Record<string, unknown>) => {
        const f = micro();
        Object.assign(f.styleConfig, { canonEnabled: true, canonVoices: 3, canonPhrasesEnabled: true }, style);
        return f;
    };

    it('clears and says them as a file opens, against the steps of its song', () => {
        const r = ok(canonFile({ canonEntries: [2, 20, 9], canonStarts: [1, 0, 0], canonEnds: [5, -1, -1], canonLoopStart: 2, canonLoopEnd: 3 }));
        expect(songLength(r.model)).toBe(4);
        const style = r.model.settings.style;
        expect(style.canonEntries).toEqual([2, -1, 9]);         // voice 4 is not in use: left as it is
        expect([style.canonStarts, style.canonEnds]).toEqual([[0, 0, 0], [-1, -1, -1]]);
        expect([style.canonLoopStart, style.canonLoopEnd]).toEqual([2, 3]);
        expect(r.issues.filter((i) => i.code.startsWith('canon.')).map((i) => [i.code, i.path, i.message])).toEqual([
            ['canon.entry', 'styleConfig.canonEntries[1]', "Voice 3's entry was on cue 21, but the song has 4 cues, so it was cleared. Voice 3 is left out of the canon until you pick its entry again."],
            ['canon.phrase', 'styleConfig.canonStarts[0]', "Voice 2's phrase reached past the song's last cue (cue 4), so it was cleared, and Voice 2 sings the whole line."],
        ]);
    });

    it('measures a song with no order set by all its tiles, page by page', () => {
        const f = canonFile({ canonEntries: [12, 15, 9] });
        delete f.globalSequence;
        delete f.timings;
        f.pages[0].sequence = [];
        const r = ok(f);
        expect(r.model.sequence).toEqual([]);
        expect(songLength(r.model)).toBe(16);
        expect(r.issues.filter((i) => i.code.startsWith('canon.'))).toEqual([]);
        expect(r.model.settings.style.canonEntries).toEqual([12, 15, 9]);
    });

    it('writes the cleared marks when the file is brought up to date, and clears nothing the second time', () => {
        const up = upgrade(canonFile({ canonEntries: [2, 20, 9], canonLoopStart: 3, canonLoopEnd: 8 }), { date: DATE })!;
        expect(up.styleConfig.canonEntries).toEqual([2, -1, 9]);
        expect([up.styleConfig.canonLoopStart, up.styleConfig.canonLoopEnd]).toEqual([-1, -1]);
        expect(ok(up).issues.filter((i) => i.code.startsWith('canon.'))).toEqual([]);
    });

    it('checks nothing while the canon is off', () => {
        const f = micro();
        Object.assign(f.styleConfig, { canonEnabled: false, canonEntries: [20, 30, 40], canonLoopStart: 50, canonLoopEnd: 60 });
        const r = ok(f);
        expect(r.issues.filter((i) => i.code.startsWith('canon.'))).toEqual([]);
        expect(r.model.settings.style.canonEntries).toEqual([20, 30, 40]);
    });
});
