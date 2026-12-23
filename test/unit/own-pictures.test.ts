// What a board of cards says once pictures of the person's own have been put on it (src/teach/own-pictures.ts).
import { describe, expect, it } from 'vitest';
import { ownPicturesSaid, unreadSaid, type OwnPicturesDone } from '../../src/teach/own-pictures';

const done = (over: Partial<OwnPicturesDone>): OwnPicturesDone => ({ placed: [], slots: 24, pagesBefore: 1, pagesNow: 1, shown: 1, unread: [], ...over });
const at = (page: number, ...slots: number[]) => slots.map((slot) => ({ page, slot }));

describe('ownPicturesSaid', () => {
    it('says one picture as a card is said: its slot, and its page once the board has more than one', () => {
        expect(ownPicturesSaid(done({ placed: at(1, 3) }))).toEqual({ text: 'Picture placed in slot 3 of 24.', inSight: false });
        expect(ownPicturesSaid(done({ placed: at(2, 4), pagesBefore: 2, pagesNow: 2, shown: 2 }))).toEqual({ text: 'Picture placed in slot 4 of 24, page 2.', inSight: false });
    });
    it('counts several, and names the page only where the board has more than one', () => {
        expect(ownPicturesSaid(done({ placed: at(1, 2, 3, 4, 5) }))).toEqual({ text: '4 pictures placed.', inSight: false });
        expect(ownPicturesSaid(done({ placed: at(2, 1, 2), pagesBefore: 3, pagesNow: 3, shown: 2 }))).toEqual({ text: '2 pictures placed on page 2.', inSight: false });
    });
    it('counts them by page where they went to more than one, in the order the pages took them, and puts that in sight', () => {
        const said = ownPicturesSaid(done({ placed: [...at(2, 23, 24), ...at(3, 24), ...at(1, 5, 6)], pagesBefore: 3, pagesNow: 3, shown: 2 }));
        expect(said).toEqual({ text: '5 pictures placed: 2 on page 2, 1 on page 3 and 2 on page 1.', inSight: true });
    });
    it('calls a page that was added for them a new page, and puts that in sight even when it is the page on show', () => {
        expect(ownPicturesSaid(done({ placed: [...at(1, 23, 24), ...at(2, 1, 2, 3)], pagesNow: 2 })))
            .toEqual({ text: '5 pictures placed: 2 on page 1 and 3 on new page 2.', inSight: true });
        expect(ownPicturesSaid(done({ placed: at(2, 1, 2), pagesNow: 2, shown: 2 }))).toEqual({ text: '2 pictures placed on new page 2.', inSight: true });
        expect(ownPicturesSaid(done({ placed: at(2, 1), pagesNow: 2, shown: 2 }))).toEqual({ text: 'Picture placed in slot 1 of 24, new page 2.', inSight: true });
        // A page that was there before is not new, however many were added after it.
        expect(ownPicturesSaid(done({ placed: [...at(2, 24), ...at(3, 1)], pagesBefore: 2, pagesNow: 3, shown: 2 })).text).toBe('2 pictures placed: 1 on page 2 and 1 on new page 3.');
    });
    it('names a file that is not a picture after the pictures, in sight; alone when nothing was a picture', () => {
        expect(ownPicturesSaid(done({ placed: at(1, 1, 2), unread: ['notes.txt'] }))).toEqual({ text: '2 pictures placed. notes.txt could not be read as a picture.', inSight: true });
        expect(ownPicturesSaid(done({ unread: ['notes.txt'] }))).toEqual({ text: 'notes.txt could not be read as a picture.', inSight: true });
    });
    it('says nothing where nothing was chosen', () => {
        expect(ownPicturesSaid(done({}))).toEqual({ text: '', inSight: false });
    });
});

describe('unreadSaid', () => {
    it('names one, lists two or three, and counts the ones after the third', () => {
        expect(unreadSaid([])).toBe('');
        expect(unreadSaid(['a.txt'])).toBe('a.txt could not be read as a picture.');
        expect(unreadSaid(['a.txt', 'b.mp3'])).toBe('2 files could not be read as pictures: a.txt and b.mp3.');
        expect(unreadSaid(['a.txt', 'b.mp3', 'c.pdf'])).toBe('3 files could not be read as pictures: a.txt, b.mp3 and c.pdf.');
        expect(unreadSaid(['a.txt', 'b.mp3', 'c.pdf', 'd.doc', 'e.zip'])).toBe('5 files could not be read as pictures: a.txt, b.mp3, c.pdf and 2 more.');
    });
    it('says a name as text of a length a line can carry: no control characters, 40 characters at most, and a word for no name', () => {
        expect(unreadSaid(['a\nb\u0000c.txt'])).toBe('a b c.txt could not be read as a picture.');
        const long = `${'x'.repeat(60)}.txt`;
        expect(unreadSaid([long])).toBe(`${'x'.repeat(39)}… could not be read as a picture.`);
        expect(unreadSaid(['   '])).toBe('A file with no name could not be read as a picture.');
    });
});
