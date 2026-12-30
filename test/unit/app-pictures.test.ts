// The app's own pictures as the pages without the app's sprite have them (src/hub/app-pictures.ts): each is held to the
// drawing in the sprite it is a copy of, so that one idea is one picture on every page.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_PICTURES, DRAWN, appPicture, type AppPicture } from '../../src/hub/app-pictures';

const read = (path: string) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SPRITE = new Map([...read('resource-creator/index.html').matchAll(/<symbol id="pi-([^"]+)" viewBox="([^"]+)">(.*?)<\/symbol>/gs)].map((m) => [m[1], { box: m[2], body: m[3].trim() }]));
const NAMES = Object.keys(APP_PICTURES) as AppPicture[];

describe('the app\'s pictures on the pages that have not got its sprite', () => {
    it('each is the sprite\'s own drawing of that name, line for line', () => {
        expect(SPRITE.size).toBeGreaterThan(60);
        for (const name of NAMES) expect(SPRITE.get(name), name).toEqual({ box: '0 0 64 64', body: `<g ${DRAWN}>${APP_PICTURES[name]}</g>` });
    });
    it('none is read out, runs anything or fetches anything, and no two are the same', () => {
        for (const name of NAMES) {
            expect(appPicture(name), name).toMatch(/^<svg class="app-pic" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g [^>]+>.*<\/g><\/svg>$/s);
            expect(appPicture(name), name).not.toMatch(/<script|<title|<desc|href|url\(|\son\w+=|NaN|undefined/i);
        }
        expect(new Set(NAMES.map(appPicture)).size).toBe(NAMES.length);
    });
    it('the start menu\'s way back to the menu, written out in its page, is the app\'s picture for the way out', () => {
        const back = [...read('index.html').matchAll(/<a class="back" href="#"([^>]*)>(.*?)<\/a>/gs)];
        expect(back).toHaveLength(3);
        for (const [, attributes, inside] of back) {
            expect(attributes).toBe(' aria-label="Back to the menu" title="Back to the menu" aria-description=""');
            expect(inside).toBe(`${appPicture('out')}<span>Menu</span>`);
        }
    });
});
