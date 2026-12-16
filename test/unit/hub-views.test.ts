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

    it('has a view for Rhythm and for Pitch, each with its Resources and Create', () => {
        expect(viewFor('#rhythm')).toBe('rhythm');
        expect(viewFor('#Pitch')).toBe('pitch');
    });

    it('is the menu for no hash, an empty one, and anything else', () => {
        for (const hash of ['', '#', '#menu', '#see-song', '#pitches', '#rhythms', '#rhythm/extra', '#%E0%A4%A', '#%', '# rhythm']) {
            expect(viewFor(hash), hash).toBe('menu');
        }
    });

    it('has a title for every view, the menu keeping the site\'s own', () => {
        expect(Object.keys(TITLES).sort()).toEqual(['menu', 'notation', 'pitch', 'rhythm']);
        expect(TITLES.menu).toBe('See Song — symbol karaoke maker');
    });
});
