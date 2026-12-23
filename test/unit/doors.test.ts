// The two doors of a section's page, Resources and Create, as drawings (src/hub/doors.ts): one drawing for one place.
// The start menu writes them out on its doors (index.html), and the Resources page draws Create's on its way across.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOOR_PICTURES } from '../../src/hub/doors';

const MENU = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
const count = (whole: string, part: string) => whole.split(part).length - 1;

describe('the doors\' drawings', () => {
    it('the start menu draws each on a door of every section: three sections, so three times each, and no door has another drawing', () => {
        expect(count(MENU, DOOR_PICTURES.resources), 'Resources').toBe(3);
        expect(count(MENU, DOOR_PICTURES.create), 'Create').toBe(3);
        const doors = [...MENU.matchAll(/<a class="door" href="([^"]+)"[^>]*>\s*<div class="tile">(<svg class="pic".*?<\/svg>)/gs)].map((m) => [m[1], m[2]] as const);
        expect(doors.map(([href]) => href).sort()).toEqual(['/resource-creator-notation/', '/resource-creator-pitch/', '/resource-creator-rhythm/', '/resources/#notation', '/resources/#pitch', '/resources/#rhythm']);
        for (const [href, drawing] of doors) expect(drawing, href).toBe(href.startsWith('/resources/') ? DOOR_PICTURES.resources : DOOR_PICTURES.create);
    });
    it('each is one SVG in the words\' own colour that is never read out, cannot take the focus and neither runs nor fetches anything', () => {
        for (const [name, picture] of Object.entries(DOOR_PICTURES)) {
            expect(picture, name).toMatch(/^<svg class="pic" viewBox="0 0 120 120" aria-hidden="true" focusable="false">.*<\/svg>$/s);
            expect(picture.match(/<svg/g), name).toHaveLength(1);
            expect(picture, `${name}: in the words' colour`).toContain('currentColor');
            expect(picture, `${name}: no colour of its own`).not.toMatch(/#[0-9a-f]{3,8}|rgb\(/i);
            expect(picture, `${name}: no words to be read`).not.toMatch(/<text|<title|<desc/);
            expect(picture, `${name}: nothing that runs or fetches`).not.toMatch(/<script|href|url\(|on\w+=/i);
        }
    });
    it('the two are told apart: Resources is headphones and a tick, Create is cards with an empty slot and a plus', () => {
        expect(DOOR_PICTURES.resources).not.toBe(DOOR_PICTURES.create);
        expect(count(DOOR_PICTURES.resources, '<rect'), 'two ear cups').toBe(2);
        expect(count(DOOR_PICTURES.create, '<rect'), 'four cards and the empty slot').toBe(5);
        expect(DOOR_PICTURES.create, 'the empty slot is a broken line').toContain('stroke-dasharray');
    });
});
