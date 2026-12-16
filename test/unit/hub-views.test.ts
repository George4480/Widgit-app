import { describe, expect, it } from 'vitest';
import { TITLES, viewFor } from '../../src/hub/views';

describe('viewFor: which view an address asks for', () => {
    it('is an area when the hash names one, in any case', () => {
        expect(viewFor('#notation')).toBe('notation');
        expect(viewFor('#Notation')).toBe('notation');
        expect(viewFor('#NOTATION')).toBe('notation');
        expect(viewFor('notation')).toBe('notation');
        expect(viewFor('#%6Eotation')).toBe('notation');
    });

    it('has no view of its own for Rhythm: its tile opens the board maker, so the hash names the menu here', () => {
        expect(viewFor('#rhythm')).toBe('menu');
    });

    it('is the menu for no hash, an empty one, and anything else', () => {
        for (const hash of ['', '#', '#menu', '#see-song', '#pitch', '#pitches', '#rhythms', '#rhythm/extra', '#%E0%A4%A', '#%', '# rhythm']) {
            expect(viewFor(hash), hash).toBe('menu');
        }
    });

    it('has a title for every view, the menu keeping the site\'s own', () => {
        expect(Object.keys(TITLES).sort()).toEqual(['menu', 'notation']);
        expect(TITLES.menu).toBe('See Song — symbol karaoke maker');
    });
});
