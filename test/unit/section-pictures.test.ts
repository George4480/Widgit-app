// The three sections' own pictures (src/hub/section-pictures.ts): one picture for one place. The start menu shows each
// on its section's card (index.html), and a way back to a section carries it, from a Resources page and from a Create
// page alike (test/e2e/place.spec.ts follows the pictures across the pages as a browser serves them).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SECTION_PICTURES } from '../../src/hub/section-pictures';
import { SECTION_NAMES } from '../../src/teach/place';

const ROOT = path.resolve(__dirname, '../..');
const MENU = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
/** The picture on each card of the start menu, by where the card goes. */
const CARDS = Object.fromEntries([...MENU.matchAll(/<a class="door" href="([^"]+)"[^>]*>\s*<div class="tile"><img src="([^"]+)"/g)].map((m) => [m[1], m[2]]));

describe('the sections\' own pictures', () => {
    it('there is one for each section that has a page of its own, and each is a file of its own', () => {
        expect(Object.keys(SECTION_PICTURES).sort()).toEqual(Object.keys(SECTION_NAMES).sort());
        expect(new Set(Object.values(SECTION_PICTURES)).size, 'three different pictures').toBe(3);
        for (const [section, address] of Object.entries(SECTION_PICTURES)) {
            expect(address, section).toMatch(new RegExp(`/src/hub/icons/${section}\\.png$`));
            expect(fs.statSync(path.join(ROOT, 'src/hub/icons', `${section}.png`)).size, `${section}: the file is there`).toBeGreaterThan(1000);
        }
    });
    it('each is the picture on its section\'s card on the start menu, and on no other card', () => {
        expect(Object.keys(CARDS).sort(), 'the start menu\'s four cards').toEqual(['#notation', '#pitch', '#rhythm', '/resource-creator/']);
        for (const [section, address] of Object.entries(SECTION_PICTURES)) {
            expect(CARDS[`#${section}`], `the ${section} card`).toBe(address.slice(address.indexOf('/src/hub/')));
            expect(Object.values(CARDS).filter((src) => src === CARDS[`#${section}`]), `${section}: on its own card alone`).toHaveLength(1);
        }
    });
});
