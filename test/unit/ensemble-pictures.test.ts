// The Ensemble page's pictures (src/ensemble/pictures.ts), the Export sheet's, which come with the sheet
// (src/ensemble/export-pictures.ts), and its tiles' colours (src/ensemble/ensemble.css). The app's own among the page's come
// from one list, which test/unit/app-pictures.test.ts holds to the app's sprite.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILE_PICTURES, PDF, STAND_INS as FILE_STAND_INS } from '../../src/ensemble/export-pictures';
import { FROM_THE_APP, LANES, STAND_INS, pictureMarkup, type Picture } from '../../src/ensemble/pictures';
import { APP_PICTURES, DRAWN } from '../../src/hub/app-pictures';

const read = (path: string) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const PAGE = read('resource-creator/index.html');
const CSS = read('src/ensemble/ensemble.css');
/** A drawing of the sprite: what is inside its symbol, and the frame it is drawn in. */
function symbol(id: string): { box: string; body: string } {
    const found = PAGE.match(new RegExp(`<symbol id="${id}" viewBox="([^"]+)">(.*?)</symbol>`, 's'));
    expect(found, `${id} is in the sprite`).not.toBeNull();
    return { box: found![1], body: found![2].trim() };
}
const LOGOS = ['ensemble', 'everyone', 'video', 'tempo', 'beats', 'settings', 'repeat'] as const;
const ON_THE_PAGE = [...LOGOS, 'lanes', ...Object.keys(FROM_THE_APP), ...Object.keys(STAND_INS)] as Picture[];
/** The Export sheet's own: it has the page's film for the whole piece, and one for each other file. */
const { Video, ...ON_THE_SHEET } = FILE_PICTURES;
/** Each as markup, by its name. */
const ALL: readonly (readonly [name: string, markup: string])[] = [...ON_THE_PAGE.map((name) => [name, pictureMarkup(name)] as const), ...Object.entries(ON_THE_SHEET)];

describe('the Ensemble page\'s pictures', () => {
    it('each it shares with the app is the app\'s own drawing, line for line', () => {
        for (const [name, id] of Object.entries(FROM_THE_APP)) {
            expect(pictureMarkup(name as Picture), `${name}, which is the app's "${id}"`).toContain(`viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g ${DRAWN}>${APP_PICTURES[id]}</g></svg>`);
        }
        const lanes = symbol(LANES[0]);
        expect([lanes.box, lanes.body]).toEqual(['0 0 96 60', `<g ${DRAWN}>${LANES[1]}</g>`]);
        const pdf = symbol('pi-pdf');
        expect([pdf.box, pdf.body]).toEqual(['0 0 64 64', `<g ${DRAWN}>${PDF}</g>`]);
        expect(ON_THE_SHEET.PDF).toContain(`viewBox="0 0 64 64" aria-hidden="true" focusable="false">${pdf.body}</svg>`);
        expect(Video).toBe(pictureMarkup('video'));
    });
    it('a picture drawn here is one the app has not got: none of its drawings is the same, and no two here are', () => {
        const theirs = new Set([...PAGE.matchAll(/<symbol id="[^"]+" viewBox="[^"]+">(.*?)<\/symbol>/gs)].map((m) => m[1].trim()));
        expect(theirs.size).toBeGreaterThan(60);
        for (const [name, body] of Object.entries({ ...STAND_INS, ...FILE_STAND_INS })) expect(theirs.has(`<g ${DRAWN}>${body}</g>`), name).toBe(false);
        expect(new Set(ALL.map(([, markup]) => markup)).size).toBe(ALL.length);
    });
    it('its logos are the owner\'s pictures, each its own file; every other is a drawing', () => {
        for (const [name, markup] of ALL) {
            if ((LOGOS as readonly string[]).includes(name)) expect(markup, name).toMatch(new RegExp(`^<img class="ens-pic" src="[^"]*/${name}\\.png[^"]*" alt="" draggable="false">$`));
            else expect(markup, name).toMatch(/^<svg class="ens-pic" viewBox="0 0 \d+ \d+" aria-hidden="true" focusable="false"><g .*<\/g><\/svg>$/s);
        }
    });
    it('none is read out, runs anything or fetches anything', () => {
        for (const [name, markup] of ALL) {
            expect(markup, name).not.toMatch(/<script|<title|<desc|href|url\(|\son\w+=/i);
            expect(markup, name).not.toMatch(/NaN|undefined/);
        }
    });
});

describe('the Ensemble page\'s tiles', () => {
    it('are the colours the other pages\' tiles are', () => {
        const of = (css: string, name: string) => css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
        for (const name of ['--pt-lav', '--pt-lav-h', '--pt-go', '--pt-go-h', '--pt-ring', '--pt-shadow', '--pt-press']) {
            const theirs = of(PAGE.slice(PAGE.indexOf('--pt-lav: ')), name);
            expect(theirs, name).toBeTruthy();
            expect(of(CSS, name), name).toBe(theirs);
        }
    });
});
