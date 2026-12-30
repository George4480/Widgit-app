// The drawings on an activity's page of levels (src/exercises/level-pictures.ts): each is held to what it stands for, the
// scale's own degrees and the level's own supports, so a drawing cannot say one thing and the level another.
import { describe, expect, it } from 'vitest';
import { helpPicture, scalePicture } from '../../src/exercises/level-pictures';
import { levelsOf } from '../../src/exercises/model';
import { PENTATONIC } from '../../src/music/pitch';
import { BELL_COLOURS } from '../../src/notation/stave-board';

/** The filled and the empty places of a scale's drawing, from its low do up. */
const places = (markup: string) => [...markup.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+" fill="([^"]+)"/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), fill: m[3] }));
/** Which beats of a row of a level's drawing are on. */
const row = (markup: string, name: 'click' | 'light') => [...markup.match(new RegExp(`<g class="${name}">(.*?)</g>`, 's'))![1].matchAll(/class="(on|off)"/g)].map((m) => m[1] === 'on');

describe('a scale\'s drawing', () => {
    it('is eight steps going up, do to the high do, each in its bell\'s colour', () => {
        const whole = places(scalePicture('whole'));
        expect(whole.map((p) => p.fill)).toEqual([...BELL_COLOURS, BELL_COLOURS[0]]);
        for (let i = 1; i < whole.length; i++) { expect(whole[i].x).toBeGreaterThan(whole[i - 1].x); expect(whole[i].y).toBeLessThan(whole[i - 1].y); }
    });
    it('the pentatonic one is the same steps with fa and ti left empty, so it is told by its gaps and not by colour alone', () => {
        const whole = places(scalePicture('whole')), five = places(scalePicture('pentatonic'));
        expect(five.map(({ x, y }) => [x, y])).toEqual(whole.map(({ x, y }) => [x, y]));
        expect(five.map((p) => p.fill)).toEqual(whole.map((p, i) => (PENTATONIC.includes((i % 7) + 1) ? p.fill : 'none')));
        expect(five.filter((p) => p.fill === 'none')).toHaveLength(2);
    });
});

describe('the drawing of a Keep the beat level', () => {
    const levels = levelsOf('rhythm', 'pulse', 'beat');
    it('shows the click and the light on each beat they are given, all the way, for the first four, or not at all', () => {
        expect(levels.length).toBeGreaterThan(2);
        for (const level of levels) {
            const beats = Array.from({ length: level.beats! }, (_, b) => b);
            const given = { all: beats.map(() => true), start: beats.map((b) => b < 4), none: beats.map(() => false) };
            expect(row(helpPicture(level), 'click'), `${level.name}, the click`).toEqual(given[level.support!.click]);
            expect(row(helpPicture(level), 'light'), `${level.name}, the light`).toEqual(given[level.support!.lamp]);
        }
    });
    it('no two levels have the same drawing, and none is read out', () => {
        expect(new Set(levels.map(helpPicture)).size).toBe(levels.length);
        for (const markup of [...levels.map(helpPicture), scalePicture('whole'), scalePicture('pentatonic')]) {
            expect(markup).toMatch(/^<svg class="[a-z-]+" viewBox="0 0 \d+ \d+" aria-hidden="true" focusable="false">.*<\/svg>$/s);
            expect(markup).not.toMatch(/<script|<title|<desc|href|url\(|\son\w+=|NaN|undefined/i);
        }
    });
});
