// The load report (the owner's review of 18 December: "Show what was restored, what was repaired and what's
// missing"). What a teacher is told once a project has opened: each fact the app gathered goes to one part, every
// warning the load raised is said once, and everything missing says how to bring it back. Pure: no browser.

import { describe, expect, it } from 'vitest';
import {
    boardFilesOf, issueLines, issueWarning, loadReport, pictureLines, SHOWN_OF_A_KIND, songLines, stepsLine, UNREADABLE_PICTURE,
    UNREADABLE_SONG, type BoardNeeds, type Issue, type PictureFacts, type ReportFacts, type SongFacts, type StepFacts,
} from '../../src/project';

const karaoke = (steps: number, timed: number): StepFacts => ({ mode: 'karaoke', pages: 1, tiles: 16, steps, timed });
const pictures = (p: Partial<PictureFacts> = {}): PictureFacts => ({ needed: [0], restored: [], from: [], needs: [], ...p });
const songs = (s: Partial<SongFacts> = {}): SongFacts => ({
    named: { vocal: null, backing: null }, held: { vocal: null, backing: null }, ...s,
});
const warn = (code: string, message: string, path = ''): Issue => issueWarning(code, path, message);

describe('the steps line: what the file itself gave back', () => {
    it('counts the steps and says how many are timed', () => {
        expect(stepsLine(karaoke(4, 4))).toBe('4 steps, all timed.');
        expect(stepsLine(karaoke(4, 3))).toBe('4 steps, 3 of them timed.');
        expect(stepsLine(karaoke(4, 1))).toBe('4 steps, 1 of them timed.');
        expect(stepsLine(karaoke(4, 0))).toBe('4 steps, none timed yet.');
    });

    it('speaks of one step as one', () => {
        expect(stepsLine(karaoke(1, 1))).toBe('1 step, timed.');
        expect(stepsLine(karaoke(1, 0))).toBe('1 step, not timed yet.');
    });

    it('says when there are no steps yet', () => {
        expect(stepsLine({ mode: 'karaoke', pages: 1, tiles: 0, steps: 0, timed: 0 })).toBe('No steps yet.');
    });

    it('counts the tiles and pages of a printable board, which has no steps', () => {
        expect(stepsLine({ mode: 'board', pages: 2, tiles: 12, steps: 0, timed: 0 })).toBe('12 tiles on 2 pages.');
        expect(stepsLine({ mode: 'board', pages: 1, tiles: 1, steps: 0, timed: 0 })).toBe('1 tile on 1 page.');
    });
});

describe('the pictures', () => {
    it('come back from the board held, and nothing is missing', () => {
        expect(pictureLines(pictures({ restored: [0], from: ['Our board (2).pdf'] })))
            .toEqual({ restored: ['The pictures, from "Our board (2).pdf".'], missing: [], notes: [] });
    });

    it('name every file they came from', () => {
        expect(pictureLines(pictures({ needed: [0, 1, 2], restored: [0, 1, 2], from: ['p1.png', 'p2.png', 'p3.png'] })).restored)
            .toEqual(['The pictures, from "p1.png", "p2.png" and "p3.png".']);
    });

    it('missing from every page say which file to drop on the page', () => {
        expect(pictureLines(pictures({ needs: ['a4p-4x4.pdf'] })))
            .toEqual({ restored: [], missing: ['The pictures. Drop "a4p-4x4.pdf" on the page to put them back.'], notes: [] });
    });

    it('missing from a project that does not name its board say what to drop', () => {
        expect(pictureLines(pictures()).missing)
            .toEqual(['The pictures. Drop the board this project was made from (its PDF or pictures) on the page to put them back.']);
    });

    it('back on some pages name the pages each way', () => {
        const lines = pictureLines(pictures({ needed: [0, 1, 2], restored: [0, 2], from: ['p1.png', 'p3.png'], needs: ['p2.png'] }));
        expect(lines.restored).toEqual(['The pictures for pages 1 and 3, from "p1.png" and "p3.png".']);
        expect(lines.missing).toEqual(['The pictures for page 2. Drop "p2.png" on the page to put them back.']);
    });

    it('that fit a project saved before boards were named say the person is asked next, not to drop anything', () => {
        expect(pictureLines(pictures({ needs: ['a4p-4x4.pdf'], asking: ['Our board (2).pdf'] })).missing)
            .toEqual(['The pictures. You will be asked next whether to use "Our board (2).pdf" for them.']);
    });

    it('that could not be drawn because a page is another size are missing, with the reason', () => {
        const lines = pictureLines(pictures({ needed: [0, 1], restored: [0], from: ['two.pdf'], unfit: [1] }));
        expect(lines.restored).toEqual(['The pictures for page 1, from "two.pdf".']);
        expect(lines.missing).toEqual(['The pictures for page 2, which could not be drawn from the file offered: its size differs from the project\'s.']);
    });

    it('missing for two reasons name the pages each reason covers', () => {
        // Page 2's file was offered but is another size; page 1's was not offered at all.
        expect(pictureLines(pictures({ needed: [0, 1], unfit: [1], needs: ['p1.png'] })).missing).toEqual([
            'The pictures for page 1. Drop "p1.png" on the page to put them back.',
            'The pictures for page 2, which could not be drawn from the file offered: its size differs from the project\'s.',
        ]);
        expect(pictureLines(pictures({ needed: [0, 1, 2], unfit: [1, 2], needs: ['p1.png'] })).missing[1])
            .toBe('The pictures for pages 2 and 3, which could not be drawn from the file offered: their size differs from the project\'s.');
    });

    it('with nothing to ask about say what to drop', () => {
        expect(pictureLines(pictures({ needs: ['a4p-4x4.pdf'], asking: [] })).missing)
            .toEqual(['The pictures. Drop "a4p-4x4.pdf" on the page to put them back.']);
    });

    it('are not missing from a page whose tiles all carry their own', () => {
        expect(pictureLines(pictures({ needed: [] }))).toEqual({ restored: [], missing: [], notes: [] });
        // Page 2 needs no board: with page 1 back, nothing is missing, and the pictures are not said to be partial.
        expect(pictureLines(pictures({ needed: [0], restored: [0], from: ['a.pdf'] })).restored).toEqual(['The pictures, from "a.pdf".']);
    });

    it('put files offered that could not be read, and why the rest were not used, in the notes', () => {
        const lines = pictureLines(pictures({
            needs: ['a4p-4x4.pdf'], skipped: ['damaged.pdf'], problem: '"other.pdf" has 2 pages; this project has 1. Nothing was changed.',
        }));
        expect(lines.notes).toEqual(['"damaged.pdf" could not be read, so it was skipped.', '"other.pdf" has 2 pages; this project has 1. Nothing was changed.']);
        expect(lines.missing).toEqual(['The pictures. Drop "a4p-4x4.pdf" on the page to put them back.']);
    });
});

describe('the songs', () => {
    const MICRO = { vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' };

    it('held are in use', () => {
        expect(songLines(songs({ named: MICRO, held: { vocal: 'Copy of song8.wav', backing: 'song8-backing-44k.wav' } }), karaoke(4, 4)))
            .toEqual({ restored: ['The vocal track, "Copy of song8.wav".', 'The backing track, "song8-backing-44k.wav".'], missing: [], notes: [] });
    });

    it('the project names and that are not held are missing, by name, with how to add them', () => {
        expect(songLines(songs({ named: MICRO }), karaoke(4, 4)).missing).toEqual([
            'The vocal track, "song8-full-44k.wav", and the backing track, "song8-backing-44k.wav". '
                + 'To add them, reload See Song, add them at the Upload step, then open this project again.',
        ]);
        expect(songLines(songs({ named: MICRO, held: { vocal: 'song8-full-44k.wav', backing: null } }), karaoke(4, 4))).toEqual({
            restored: ['The vocal track, "song8-full-44k.wav".'],
            missing: ['The backing track, "song8-backing-44k.wav". To add it, reload See Song, add it at the Upload step, then open this project again.'],
            notes: [],
        });
    });

    it('the project has but does not name are missing all the same', () => {
        expect(songLines(songs({ named: { vocal: '', backing: '' } }), karaoke(4, 0)).missing).toEqual([
            'The vocal track and the backing track. To add them, reload See Song, add them at the Upload step, then open this project again.',
        ]);
        expect(songLines(songs({ named: { vocal: '', backing: null } }), karaoke(4, 0)).missing).toEqual([
            'The vocal track. To add it, reload See Song, add it at the Upload step, then open this project again.',
        ]);
    });

    it('a project timed against a song it does not name needs that song', () => {
        expect(songLines(songs(), karaoke(8, 8)).missing).toEqual([
            'The song this project was timed against. To add it, reload See Song, add it at the Upload step, then open this project again.',
        ]);
        // Nothing timed and nothing named: nothing is missing.
        expect(songLines(songs(), karaoke(8, 0))).toEqual({ restored: [], missing: [], notes: [] });
        // A song held for it is the one it is played with: nothing is missing.
        expect(songLines(songs({ held: { vocal: 'warm-up.wav', backing: null } }), karaoke(8, 8)).missing).toEqual([]);
    });

    const mismatch = 'The song loaded now is not the recording this project was timed against ("song8-full-44k.wav"), so its cues may not line up with it.';

    const toAdd = {
        vocal: 'The vocal track, "song8-full-44k.wav". To add it, reload See Song, add it at the Upload step, then open this project again.',
        backing: 'The backing track, "song8-backing-44k.wav". To add it, reload See Song, add it at the Upload step, then open this project again.',
        both: 'The vocal track, "song8-full-44k.wav", and the backing track, "song8-backing-44k.wav". '
            + 'To add them, reload See Song, add them at the Upload step, then open this project again.',
    };
    const otherBacking = 'The backing track loaded now ("other-backing.wav") is not this project\'s, so a Backing Video made with it may not line up with the cues.';

    it('that are another recording play, but are not back: the project\'s own is to add, and the sentence says which one the cues were timed against', () => {
        expect(songLines(songs({ named: { vocal: 'song8-full-44k.wav', backing: null }, held: { vocal: 'other.wav', backing: null }, other: ['vocal'], mismatch }), karaoke(4, 4)))
            .toEqual({ restored: [], missing: [toAdd.vocal, mismatch], notes: [] });
        // The players are given the vocal track: the backing track held with it is the project's own, and back.
        expect(songLines(songs({ named: MICRO, held: { vocal: 'other.wav', backing: 'song8-backing-44k.wav' }, other: ['vocal'], mismatch }), karaoke(4, 4)))
            .toEqual({ restored: ['The backing track, "song8-backing-44k.wav".'], missing: [toAdd.vocal, mismatch], notes: [] });
        // With no vocal track held, the players are given the backing track, and that is the one that is not back.
        expect(songLines(songs({ named: MICRO, held: { vocal: null, backing: 'other.wav' }, other: ['backing'], mismatch }), karaoke(4, 4)))
            .toEqual({ restored: [], missing: [toAdd.both, mismatch], notes: [] });
        // The sentence alone marks the players' song as another recording, whichever track it is.
        expect(songLines(songs({ named: MICRO, held: { vocal: 'other.wav', backing: null }, mismatch }), karaoke(4, 4)).restored).toEqual([]);
    });

    it('a backing track that is another recording is not back, and is said, though the vocal track is the project\'s own', () => {
        // The players have the vocal track, so the backing track is heard only in a Backing Video.
        expect(songLines(songs({ named: MICRO, held: { vocal: 'song8-full-44k.wav', backing: 'other-backing.wav' }, other: ['backing'] }), karaoke(4, 4)))
            .toEqual({ restored: ['The vocal track, "song8-full-44k.wav".'], missing: [toAdd.backing, otherBacking], notes: [] });
        // Both are another song's (a project opened after another, in the same session): neither is back, both are to
        // add, and each is said.
        expect(songLines(songs({ named: MICRO, held: { vocal: 'other.wav', backing: 'other-backing.wav' }, other: ['vocal', 'backing'], mismatch }), karaoke(4, 4)))
            .toEqual({ restored: [], missing: [toAdd.both, mismatch, otherBacking], notes: [] });
        // A backing track held for a project that names none is not checked: it is in use.
        expect(songLines(songs({ named: { vocal: 'song8-full-44k.wav', backing: null }, held: { vocal: 'song8-full-44k.wav', backing: 'extra.wav' } }), karaoke(4, 4)).restored)
            .toEqual(['The vocal track, "song8-full-44k.wav".', 'The backing track, "extra.wav".']);
        // A backing track known not to play makes no Backing Video, so nothing is said of one; the project's own is to
        // add. (The load decodes only the song the players are given, so it does not know this today.)
        expect(songLines(songs({ named: MICRO, held: { vocal: 'song8-full-44k.wav', backing: 'other-backing.wav' }, unreadable: 'backing', other: ['backing'] }), karaoke(4, 4)))
            .toEqual({ restored: ['The vocal track, "song8-full-44k.wav".'], missing: [toAdd.backing], notes: [] });
    });

    it('held that could not be read are not back, and the project\'s own track is missing, with how to add it', () => {
        // The file that could not be read is not the recording the cues were timed against either; that it could not
        // be read is the load's own warning, so the mismatch is not said as well.
        expect(songLines(songs({ named: MICRO, held: { vocal: 'broken.wav', backing: 'song8-backing-44k.wav' }, unreadable: 'vocal', other: ['vocal'], mismatch }), karaoke(4, 4)))
            .toEqual({
                restored: ['The backing track, "song8-backing-44k.wav".'],
                missing: ['The vocal track, "song8-full-44k.wav". To add it, reload See Song, add it at the Upload step, then open this project again.'],
                notes: [],
            });
        // Timed against a song it does not name: the song that could not be read is no song for it.
        expect(songLines(songs({ held: { vocal: 'broken.wav', backing: null }, unreadable: 'vocal' }), karaoke(8, 8)).missing).toEqual([
            'The song this project was timed against. To add it, reload See Song, add it at the Upload step, then open this project again.',
        ]);
    });

    it('of a board made from cards are made from its music, again or in Create', () => {
        expect(songLines(songs({ named: MICRO, made: 'again' }), karaoke(4, 4)))
            .toEqual({ restored: [], missing: [], notes: ['Its audio is being made again, as it was made: at its tempo, with its sound.'] });
        expect(songLines(songs({ named: MICRO, made: 'create' }), karaoke(4, 4))).toEqual({
            restored: [], notes: [],
            missing: ['This board was made from cards in Create. Open it there, from the same cards, to make its audio again.'],
        });
    });
});

describe('the warnings', () => {
    it('each go to one part: a tile picture or a song not read is missing, a caution is a note, the rest are repairs', () => {
        const issues = [
            warn('timings.unreadable', 'The recorded timing of step 2 could not be read, so the step is untimed.'),
            warn('version.newer', 'This project was saved by a newer version of See Song (format 0.9.0). Parts of it this version does not know will not be kept if you save.'),
            warn(UNREADABLE_PICTURE, 'The picture on tile 3 of page 1 could not be read, so a placeholder was put there.', 'pages[0].symbols[2]'),
            warn(UNREADABLE_SONG, '"broken.wav" could not be read as a song, so the project opens without sound.', 'audio'),
            warn('key.unknown', 'The file has a section this version does not know (marks); it will not be kept if you save.', 'marks'),
            warn('sequence.legacy', 'This project has the reading order of an older version, kept page by page. It was brought up to date.'),
            warn('round.invalid', 'The round loop could not be read, so it was cleared.'),
        ];
        expect(issueLines(issues)).toEqual({
            repaired: [
                'The recorded timing of step 2 could not be read, so the step is untimed.',
                'The round loop could not be read, so it was cleared.',
            ],
            pictures: ['The picture on tile 3 of page 1 could not be read, so a placeholder was put there. To put the picture back, select the tile in the Define view and use "Add your own image as a tile".'],
            songs: ['"broken.wav" could not be read as a song, so the project opens without sound.'],
            notes: [
                'This project was saved by a newer version of See Song (format 0.9.0). Parts of it this version does not know will not be kept if you save.',
                'The file has a section this version does not know (marks); it will not be kept if you save.',
                'This project has the reading order of an older version, kept page by page. It was brought up to date.',
            ],
        });
    });

    it('are listed by kind, a kind where it was first raised, and past three of a kind the rest are counted', () => {
        const geometry = (n: number) => warn('tile.geometry', `Tile ${n} on page 1 has no usable x; 0 was used.`);
        const issues = [geometry(1), warn('title.invalid', "The song's title could not be read, so it is blank."), geometry(2), geometry(3), geometry(4), geometry(5)];
        expect(SHOWN_OF_A_KIND).toBe(3);
        expect(issueLines(issues).repaired).toEqual([
            'Tile 1 on page 1 has no usable x; 0 was used.',
            'Tile 2 on page 1 has no usable x; 0 was used.',
            'Tile 3 on page 1 has no usable x; 0 was used.',
            '…and 2 more of the same kind.',
            "The song's title could not be read, so it is blank.",
        ]);
        // Exactly three of a kind are all listed.
        expect(issueLines([geometry(1), geometry(2), geometry(3)]).repaired).toHaveLength(3);
        expect(issueLines([geometry(1), geometry(2), geometry(3), geometry(4)]).repaired.at(-1)).toBe('…and 1 more of the same kind.');
    });

    it('a load that opened has no errors to say, and none is said', () => {
        expect(issueLines([{ level: 'error', code: 'file.not-object', path: '', message: 'This is not a project file.' }]))
            .toEqual({ repaired: [], pictures: [], songs: [], notes: [] });
    });
});

describe('the report', () => {
    const facts = (f: Partial<ReportFacts> = {}): ReportFacts => ({
        title: 'Micro', steps: karaoke(4, 4), pictures: pictures({ needs: ['a4p-4x4.pdf'] }),
        songs: songs({ named: { vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' } }), issues: [], ...f,
    });

    it('names the project, and says what came back, what was repaired and what is missing, in that order', () => {
        const report = loadReport(facts({
            issues: [
                warn('timings.unreadable', 'The recorded timing of step 2 could not be read, so the step is untimed.'),
                warn(UNREADABLE_PICTURE, 'The picture on tile 1 of page 1 could not be read, so a placeholder was put there.', 'pages[0].symbols[0]'),
                warn('version.newer', 'This project was saved by a newer version of See Song (format 0.9.0). Parts of it this version does not know will not be kept if you save.'),
            ],
            steps: karaoke(4, 3),
            notes: ['One file in the package that the project does not use was left out.'],
        }));
        expect(report).toEqual({
            title: 'Project "Micro" is open.',
            restored: ['4 steps, 3 of them timed.'],
            repaired: ['The recorded timing of step 2 could not be read, so the step is untimed.'],
            missing: [
                'The pictures. Drop "a4p-4x4.pdf" on the page to put them back.',
                'The picture on tile 1 of page 1 could not be read, so a placeholder was put there. To put the picture back, select the tile in the Define view and use "Add your own image as a tile".',
                'The vocal track, "song8-full-44k.wav", and the backing track, "song8-backing-44k.wav". To add them, reload See Song, add them at the Upload step, then open this project again.',
            ],
            notes: [
                'This project was saved by a newer version of See Song (format 0.9.0). Parts of it this version does not know will not be kept if you save.',
                'One file in the package that the project does not use was left out.',
            ],
        });
    });

    it('of a project with everything it needs restores it all and lists nothing else', () => {
        expect(loadReport(facts({
            pictures: pictures({ restored: [0], from: ['a4p-4x4.pdf'] }),
            songs: songs({ named: { vocal: 'song8-full-44k.wav', backing: null }, held: { vocal: 'song8-full-44k.wav', backing: null } }),
        }))).toEqual({
            title: 'Project "Micro" is open.',
            restored: ['4 steps, all timed.', 'The pictures, from "a4p-4x4.pdf".', 'The vocal track, "song8-full-44k.wav".'],
            repaired: [], missing: [], notes: [],
        });
    });

    it('says what is missing pictures first, then a song that could not be read, then the tracks to add', () => {
        const report = loadReport(facts({
            songs: songs({ named: { vocal: 'song8-full-44k.wav', backing: 'b.wav' }, held: { vocal: 'broken.wav', backing: null }, unreadable: 'vocal' }),
            issues: [warn(UNREADABLE_SONG, '"broken.wav" could not be read as a song, so the project opens without sound.', 'audio')],
        }));
        expect(report.restored).toEqual(['4 steps, all timed.']);
        expect(report.missing).toEqual([
            'The pictures. Drop "a4p-4x4.pdf" on the page to put them back.',
            '"broken.wav" could not be read as a song, so the project opens without sound.',
            'The vocal track, "song8-full-44k.wav", and the backing track, "b.wav". To add them, reload See Song, add them at the Upload step, then open this project again.',
        ]);
    });

    it('of a printable board counts its tiles, and has no pictures or songs to speak of', () => {
        expect(loadReport({ title: '', steps: { mode: 'board', pages: 1, tiles: 6, steps: 0, timed: 0 }, pictures: null, songs: null, issues: [] }))
            .toEqual({ title: 'The project is open.', restored: ['6 tiles on 1 page.'], repaired: [], missing: [], notes: [] });
    });

    it('puts the board\'s notes after the cautions and before the opening\'s own', () => {
        const report = loadReport(facts({
            pictures: pictures({ needs: ['a4p-4x4.pdf'], skipped: ['damaged.pdf'] }),
            songs: songs({ made: 'again' }),
            issues: [warn('key.unknown', 'The file has a section this version does not know (marks); it will not be kept if you save.', 'marks')],
            notes: ['One file in the package that the project does not use was left out.'],
        }));
        expect(report.notes).toEqual([
            'The file has a section this version does not know (marks); it will not be kept if you save.',
            '"damaged.pdf" could not be read, so it was skipped.',
            'Its audio is being made again, as it was made: at its tempo, with its sound.',
            'One file in the package that the project does not use was left out.',
        ]);
    });
});

describe('the board a project names', () => {
    const page = (asset?: string) => ({ width: 100, height: 100, ...(asset ? { source: { asset, page: 1 } } : {}) });
    const needs = (n: Partial<BoardNeeds>): BoardNeeds => ({
        mode: 'karaoke', pages: [page()], assets: [], names: { pdfName: '', imageNames: [], audioVocalName: '', audioBackingName: '' }, ...n,
    });

    it('is named by content where the project records it', () => {
        const model = needs({
            pages: [page('sha256:aa'), page('sha256:bb'), page('sha256:aa')],
            assets: [{ id: 'sha256:aa', kind: 'image', bytes: 1, name: 'p1.png' }, { id: 'sha256:bb', kind: 'image', bytes: 1, name: 'p2.png' }],
            names: { pdfName: 'old.pdf', imageNames: [], audioVocalName: '', audioBackingName: '' },
        });
        expect(boardFilesOf(model)).toEqual(['p1.png', 'p2.png']);
        expect(boardFilesOf(model, [1])).toEqual(['p2.png']);
        expect(boardFilesOf(model, [2])).toEqual(['p1.png']);
    });

    it('is named as it was saved where the project does not record its content', () => {
        expect(boardFilesOf(needs({ names: { pdfName: 'a4p-4x4.pdf', imageNames: [], audioVocalName: '', audioBackingName: '' } })))
            .toEqual(['a4p-4x4.pdf']);
        const images = needs({ pages: [page(), page(), page()], names: { pdfName: '', imageNames: ['a.png', 'b.png', 'c.png'], audioVocalName: '', audioBackingName: '' } });
        expect(boardFilesOf(images)).toEqual(['a.png', 'b.png', 'c.png']);
        expect(boardFilesOf(images, [0, 2])).toEqual(['a.png', 'c.png']);
    });

    it('is not named where the project does not say', () => {
        expect(boardFilesOf(needs({}))).toEqual([]);
    });
});
