// The small drawings of the teaching settings (src/exercises/settings-pictures.ts).
import { describe, expect, it } from 'vitest';
import { SETTINGS_INK, SETTINGS_ON, SETTINGS_ON_DEEP, SETTINGS_PICTURES, bellProperties, doStaysOn, mixed, settingsProperties } from '../../src/exercises/settings-pictures';
import { BELL_COLOURS } from '../../src/notation/stave-board';

const DO = BELL_COLOURS[0];

describe('the teaching settings\' drawings', () => {
    it('each is one SVG that is never read out and cannot take the focus', () => {
        for (const [name, picture] of Object.entries(SETTINGS_PICTURES)) {
            expect(picture, name).toMatch(/^<svg viewBox="0 0 \d+ \d+" aria-hidden="true" focusable="false">.*<\/svg>$/s);
            expect(picture.match(/<svg/g), name).toHaveLength(1);
            expect(picture, `${name}: no words to be read`).not.toMatch(/<text|<title|<desc/);
            expect(picture, `${name}: nothing that runs or fetches`).not.toMatch(/<script|href|url\(|on\w+=/i);
            expect(picture, `${name}: every number is a number`).not.toMatch(/NaN|undefined|Infinity/);
        }
    });
    it('there is one for the dialog, one for each of its four groups, one for each speed and one for each way do can be; all but the two of do are in the words\' own colour', () => {
        expect(Object.keys(SETTINGS_PICTURES).sort()).toEqual(['doMoves', 'doStays', 'heard', 'pitch', 'quick', 'seen', 'slow', 'steady', 'tempo', 'title']);
        for (const name of ['title', 'seen', 'tempo', 'heard', 'pitch', 'slow', 'steady', 'quick'] as const) {
            expect(SETTINGS_PICTURES[name], name).toContain('currentColor');
            // So it can stand on a badge of any group's colour: it names no colour of its own.
            expect(SETTINGS_PICTURES[name], `${name}: no colour of its own`).not.toMatch(/#[0-9a-f]{3,8}|rgb\(/i);
        }
    });
    it('the speeds are told apart by how many chevrons they have: one, two, three', () => {
        const chevrons = (picture: string) => picture.match(/<path /g)?.length;
        expect([chevrons(SETTINGS_PICTURES.slow), chevrons(SETTINGS_PICTURES.steady), chevrons(SETTINGS_PICTURES.quick)]).toEqual([1, 2, 3]);
    });
    it('do is the do bell\'s red in both drawings of where do is, and no other bell\'s colour is in them', () => {
        for (const picture of [SETTINGS_PICTURES.doMoves, SETTINGS_PICTURES.doStays]) {
            expect(picture).toContain(`fill="${DO}"`);
            for (const other of BELL_COLOURS.slice(1)) expect(picture).not.toContain(other);
        }
    });
    it('both have a row of eight steps, one for each key; do stays on one of them, and moves over three', () => {
        const steps = (picture: string) => picture.match(/<rect /g)?.length;
        const discs = (picture: string) => picture.match(/<circle /g)?.length;
        expect([steps(SETTINGS_PICTURES.doMoves), steps(SETTINGS_PICTURES.doStays)]).toEqual([8, 8]);
        // Do moves: where it is, and two places it was (broken rings, in the words' colour and not do's), with a hop between each.
        expect(discs(SETTINGS_PICTURES.doMoves)).toBe(3);
        expect(SETTINGS_PICTURES.doMoves.match(/stroke-dasharray/g)).toHaveLength(2);
        expect(SETTINGS_PICTURES.doMoves.match(new RegExp(`fill="${DO}"`, 'g')), 'one do').toHaveLength(1);
        // Do stays: one disc, and the step under it is do's colour too.
        expect(discs(SETTINGS_PICTURES.doStays)).toBe(1);
        expect(SETTINGS_PICTURES.doStays.match(new RegExp(`<rect [^>]*fill="${DO}"`, 'g')), 'the step do is on').toHaveLength(1);
        expect(SETTINGS_PICTURES.doStays).not.toContain('stroke-dasharray');
    });
    it('"Do stays" is drawn with do over the step of the key chosen: its disc, its pin and the step itself, on any of the eight', () => {
        const stepXs = [...SETTINGS_PICTURES.doMoves.matchAll(/<rect x="([\d.]+)"/g)].map((m) => Number(m[1]));
        expect(stepXs).toHaveLength(8);
        for (let i = 0; i < 8; i++) {
            const picture = doStaysOn(i);
            const steps = [...picture.matchAll(/<rect x="([\d.]+)"[^>]*fill="([^"]+)"/g)].map((m) => [Number(m[1]), m[2]] as const);
            expect(steps.map(([, fill]) => fill === DO), `step ${i}`).toEqual(Array.from({ length: 8 }, (_, k) => k === i));
            const middle = steps[i][0] + 5;
            expect(Number(picture.match(/<circle cx="([\d.]+)"/)![1]), `the disc is over step ${i}`).toBeCloseTo(middle, 1);
            expect(Number(picture.match(/<path d="M([\d.]+) /)![1]), `and its pin`).toBeCloseTo(middle, 1);
        }
        expect(SETTINGS_PICTURES.doStays, 'at first on C, the third').toBe(doStaysOn(2));
        // A key that is none of the eight is drawn as the nearest, never off the row or as nonsense.
        expect([doStaysOn(-1), doStaysOn(8), doStaysOn(2.4), doStaysOn(Number.NaN)]).toEqual([doStaysOn(0), doStaysOn(7), doStaysOn(2), doStaysOn(0)]);
    });
    it('the bells\' colours are handed to the dialog as its own properties, do first', () => {
        expect(bellProperties().map(([name]) => name)).toEqual(['--bell-1', '--bell-2', '--bell-3', '--bell-4', '--bell-5', '--bell-6', '--bell-7']);
        expect(bellProperties().map(([, colour]) => colour), 'the bells\' own colours, in the scale\'s order').toEqual([...BELL_COLOURS]);
        expect(bellProperties()[0]).toEqual(['--bell-1', DO]);
    });
    it('what is on or chosen is one colour, sol\'s teal; made deep, the dialog\'s pale words stand on it at 4.5 to 1 or more, so a chosen card is not turned dark on bright', () => {
        expect(SETTINGS_ON).toBe(BELL_COLOURS[4]);
        expect([SETTINGS_ON, SETTINGS_ON_DEEP], 'the two, as they are').toEqual(['#26b0a4', '#1f7477']);
        const lum = (hex: string) => [0, 1, 2].map((i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
            .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
        const PALE = '#f4f3ff';   // --text in src/ui/tokens.css
        expect(ratio(PALE, SETTINGS_ON_DEEP), 'pale words on the deep teal').toBeGreaterThanOrEqual(4.5);
        expect(ratio(PALE, SETTINGS_ON), 'on the teal itself they would not: hence the deep one').toBeLessThan(4.5);
        expect(ratio(SETTINGS_INK, SETTINGS_ON), 'a switch\'s dark knob on the teal').toBeGreaterThanOrEqual(4.5);
        expect(ratio(SETTINGS_ON, '#000000'), 'the teal on black, for a person who asks for more contrast').toBeGreaterThanOrEqual(7);
        // Deep, and still a teal: more of the teal than of the dark it is mixed into, and greener and bluer than it is red.
        const [r, g, b] = [0, 1, 2].map((i) => parseInt(SETTINGS_ON_DEEP.slice(1 + 2 * i, 3 + 2 * i), 16));
        expect(g > r * 2 && b > r * 2).toBe(true);
    });
    it('a colour mixed into another: none of it is the other, all of it is itself, half is half-way; a share out of range is the nearest end', () => {
        expect(mixed('#ffffff', '#000000', 0)).toBe('#000000');
        expect(mixed('#ffffff', '#000000', 1)).toBe('#ffffff');
        expect(mixed('#ffffff', '#000000', 0.5)).toBe('#808080');
        expect(mixed('#102030', '#302010', 0.5)).toBe('#202020');
        expect(mixed('#26b0a4', '#14122e', 0.62), 'the teal, 62 parts in 100, in the dialog\'s dark').toBe('#1f7477');
        expect([mixed('#ffffff', '#000000', -1), mixed('#ffffff', '#000000', 2)]).toEqual(['#000000', '#ffffff']);
        expect(mixed('#0a0b0c', '#0a0b0c', 0.3), 'two digits for each part').toBe('#0a0b0c');
    });
    it('the dialog is handed the bells\' colours and the two of what is on or chosen', () => {
        expect(settingsProperties().map(([name]) => name)).toEqual(['--bell-1', '--bell-2', '--bell-3', '--bell-4', '--bell-5', '--bell-6', '--bell-7', '--on', '--on-deep']);
        expect(settingsProperties().slice(0, 7).map(([, colour]) => colour), 'the bells\'').toEqual([...BELL_COLOURS]);
        expect(settingsProperties().slice(7), 'what is on or chosen: the teal, and the teal made deep').toEqual([['--on', '#26b0a4'], ['--on-deep', '#1f7477']]);
    });
});
