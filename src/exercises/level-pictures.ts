// The small drawings on an activity's page of levels: what its choosers choose between where that is not a card, and what
// a level gives where it has no cards to show. Drawn from what they stand for (the scale's own degrees, the level's own
// supports), so a drawing cannot say one thing and the level another.
//
// Decoration, every one: each stands beside words that say the same, and none is read out. Styled in exercises.css.
//
// Pure: strings, no page.

import { PENTATONIC } from '../music/pitch';
import { BELL_COLOURS } from '../notation/stave-board';
import type { Level, Scale, Support } from './model';
import { APP_PICTURES } from '../hub/app-pictures';

const svg = (cls: string, box: string, body: string) => `<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;

/**
 * A scale, as the bells that are out for it: eight steps going up in the bells' own colours, do to the high do. A bell the
 * scale leaves out is a ring where it would stand, so the five and the eight are told apart by their gaps, not by their
 * colours alone.
 */
export function scalePicture(scale: Scale): string {
    const steps = Array.from({ length: 8 }, (_, i) => {
        const degree = (i % 7) + 1, at = `cx="${5 + i * 8}" cy="${29 - i * 3.4}"`;
        return scale === 'whole' || PENTATONIC.includes(degree)
            ? `<circle ${at} r="4" fill="${BELL_COLOURS[degree - 1]}"/>`
            : `<circle ${at} r="3.1" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.6"/>`;
    });
    return svg('scale-pic', '0 0 66 34', steps.join(''));
}

/**
 * The help a Keep the beat level gives, beat by beat: over, the click, a speaker and a bar for each beat it sounds on;
 * under, the light, a lamp and a disc for each beat it shows. A beat without it is an outline.
 */
export function helpPicture(level: Pick<Level, 'beats' | 'support'>): string {
    const beats = level.beats ?? 8, { support } = level;
    const on = (given: Support | undefined, b: number) => given === 'all' || (given === 'start' && b < 4);
    const x = (b: number) => 44 + b * 23;
    const row = (given: Support | undefined, mark: (b: number, cls: string) => string) => Array.from({ length: beats }, (_, b) => mark(b, on(given, b) ? 'on' : 'off')).join('');
    return svg('help-pic', `0 0 ${x(beats - 1) + 12} 56`,
        `<g class="click-sign" transform="translate(3 2) scale(0.38)" fill="none" stroke="#1b1740" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${APP_PICTURES.speaker}</g>`
        + `<g class="click">${row(support?.click, (b, cls) => `<rect class="${cls}" x="${x(b) - 4}" y="4" width="8" height="20" rx="3"/>`)}</g>`
        + `<g class="lamp-sign"><circle cx="15" cy="42" r="5.5"/><path d="M15 32v-2M15 54v-2M5 42H3M27 42h-2M8 35l-1.5-1.5M23.5 50.5L22 49M8 49l-1.5 1.5M23.5 33.5L22 35"/></g>`
        + `<g class="light">${row(support?.lamp, (b, cls) => `<circle class="${cls}" cx="${x(b)}" cy="42" r="8"/>`)}</g>`);
}
