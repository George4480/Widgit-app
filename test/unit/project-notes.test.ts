// What a person is told when pictures could not be read (src/project/notes.ts).
// Pure: the issues a load reports in, one sentence out.

import { describe, expect, it } from 'vitest';
import { issueWarning, lostPicturesNote, UNREADABLE_PICTURE, type Issue } from '../../src/project';

const lost = (page: number, tile: number): Issue =>
    issueWarning(UNREADABLE_PICTURE, `pages[${page}].symbols[${tile}]`, `The picture on tile ${tile + 1} of page ${page + 1} could not be read, so a placeholder was put there.`);

const PUT_BACK = 'select the tile in the Define view and use "Add your own image as a tile".';

describe('the sentence about pictures that could not be read', () => {
    it('is nothing when every picture could be read', () => {
        expect(lostPicturesNote([])).toBeNull();
    });

    it('counts as a person does: tile 2 of page 1 is tile index 1 of page index 0', () => {
        expect(lostPicturesNote([lost(0, 1)])).toBe(
            `The picture on tile 2 of page 1 could not be read, so a placeholder was put there. To put the picture back, ${PUT_BACK}`,
        );
    });

    it('names two or three, with "and" before the last', () => {
        expect(lostPicturesNote([lost(0, 1), lost(1, 0)])).toBe(
            'The pictures on tile 2 of page 1 and tile 1 of page 2 could not be read, so placeholders were put there. '
            + 'To put each picture back, select its tile in the Define view and use "Add your own image as a tile".',
        );
        expect(lostPicturesNote([lost(0, 1), lost(0, 4), lost(2, 0)])).toContain('The pictures on tile 2 of page 1, tile 5 of page 1 and tile 1 of page 3 could not be read');
    });

    it('names three and counts the rest', () => {
        const note = lostPicturesNote([lost(0, 0), lost(0, 1), lost(0, 2), lost(0, 3), lost(1, 0)])!;
        expect(note).toContain('The pictures on tile 1 of page 1, tile 2 of page 1, tile 3 of page 1 and 2 more could not be read');
        expect(note).not.toContain('tile 4 of page 1');
    });

    it('ignores warnings about anything else, and issues that name no tile', () => {
        const other = issueWarning('sequence.invalid-steps', 'globalSequence', 'A step points at no tile.');
        expect(lostPicturesNote([other])).toBeNull();
        expect(lostPicturesNote([other, lost(0, 1)])).toContain('tile 2 of page 1');
        expect(lostPicturesNote([issueWarning(UNREADABLE_PICTURE, '', 'x')])).toBeNull();
    });
});
