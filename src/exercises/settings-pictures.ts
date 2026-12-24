// The small drawings of the teaching settings (src/exercises/page.ts, buildSettings): one for the dialog, one for each
// of its four groups, one for each speed, and one for each of the two ways do can be. They are drawn here, as SVG, in the page's own
// colours (currentColor) and the bells': do is the red of the do bell, wherever the key puts it.
//
// Decoration only. Each stands beside words that say the same thing, and none is read out.
//
// Pure: strings, no page.

import { BELL_COLOURS } from '../notation/stave-board';

const svg = (box: string, body: string) => `<svg viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const LINE = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';

/** Chevrons, one to three: the more, the quicker. */
const chevrons = (n: number) => svg('0 0 36 20', `<g ${LINE}>${Array.from({ length: n }, (_, i) => `<path d="M${(36 - n * 9) / 2 + i * 9 + 1.5} 4l6 6-6 6"/>`).join('')}</g>`);

// The two drawings of do share a row of eight steps, one for each key the list offers (B flat to F), with do as a disc
// in the do bell's red over the step it is on.
const STEPS = 8, STEP = 14.4, LEFT = 6, DISC = 14;
const middle = (i: number) => LEFT + i * STEP + 5;
const steps = (on = -1) => Array.from({ length: STEPS }, (_, i) =>
    `<rect x="${(LEFT + i * STEP).toFixed(1)}" y="33" width="10" height="7" rx="2.5" fill="${i === on ? BELL_COLOURS[0] : 'currentColor'}"${i === on ? '' : ' opacity="0.3"'}/>`).join('');
/** Do over step `i`: a disc where it is, a broken ring where it was. */
const disc = (i: number, was = false) => (was
    ? `<circle cx="${middle(i).toFixed(1)}" cy="${DISC}" r="6.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3.4 2.6" opacity="0.75"/>`
    : `<circle cx="${middle(i).toFixed(1)}" cy="${DISC}" r="7.5" fill="${BELL_COLOURS[0]}" stroke="#fff" stroke-width="1.6"/>`);
/** A hop from over step `a` to over step `b`. */
const hop = (a: number, b: number) => {
    const from = middle(a) + 6, to = middle(b) - 6, top = DISC - 17;
    return `<path d="M${from.toFixed(1)} ${DISC - 8}Q${((from + to) / 2).toFixed(1)} ${top} ${to.toFixed(1)} ${DISC - 8}"/>`;
};

/**
 * Do stays, drawn on step `i` of the eight (0 for the first key the settings offer, B flat, to 7 for F): the drawing
 * shows the key that is chosen. A step that is not one of the eight is drawn as the nearest.
 */
export function doStaysOn(i: number): string {
    const at = Math.max(0, Math.min(STEPS - 1, Math.round(Number.isFinite(i) ? i : 0)));
    return svg('0 0 124 44', `${steps(at)}<path d="M${middle(at).toFixed(1)} ${DISC + 8}V32" stroke="${BELL_COLOURS[0]}" stroke-width="2.4" stroke-linecap="round"/>${disc(at)}`);
}

export const SETTINGS_PICTURES = {
    /** The dialog: three sliders. */
    title: svg('0 0 24 24', `<g ${LINE}><path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10"/><circle cx="15" cy="6" r="2.4"/><circle cx="9" cy="12" r="2.4"/><circle cx="17" cy="18" r="2.4"/></g>`),
    /** What is seen: an eye. */
    seen: svg('0 0 24 24', `<g ${LINE}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></g>`),
    /** What is heard: a speaker sounding. */
    heard: svg('0 0 24 24', `<g ${LINE}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5"/><path d="M18 7a7 7 0 0 1 0 10"/></g>`),
    /** Tempo: a metronome, its arm swung to one side with its weight on it. */
    tempo: svg('0 0 24 24', `<g ${LINE}><path d="M9.6 3.5h4.8l3.9 17H5.7l3.9-17Z"/><path d="M12 16.5l5-11"/></g><circle cx="14.9" cy="10.1" r="1.9" fill="currentColor"/>`),
    /** Pitch, where do is: steps going up, and do on one of them (the two drawings of do, in small). */
    pitch: svg('0 0 24 24', `<path ${LINE} d="M3 20h6v-5.5h6V9h6"/><circle cx="11.4" cy="10.5" r="2.4" fill="currentColor"/>`),
    slow: chevrons(1),
    steady: chevrons(2),
    quick: chevrons(3),
    /** Do moves: where it was the last two rounds, as broken rings, and where it is now, with the hops between. */
    doMoves: svg('0 0 124 44', `${steps()}${disc(1, true)}${disc(4, true)}${disc(6)}<g ${LINE} stroke-width="1.8">${hop(1, 4)}${hop(4, 6)}</g>`),
    /** Do stays: on one step, held there. Here on the third, C, where it is at first (doStaysOn draws it on any). */
    doStays: doStaysOn(2),
} as const;

export type SettingsPicture = keyof typeof SETTINGS_PICTURES;

/** The bells' colours as the dialog's own properties (--bell-1 for do … --bell-7 for ti), so its styles name no colour of their own. */
export const bellProperties = (): [string, string][] => BELL_COLOURS.map((colour, i) => [`--bell-${i + 1}`, colour]);

/** The dark the dialog writes in on a bright ground. */
export const SETTINGS_INK = '#14122e';
/** `share` (0 to 1) of one colour mixed into another, both written #rrggbb: a colour of the same kind. */
export function mixed(colour: string, into: string, share: number): string {
    const part = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
    const s = Math.max(0, Math.min(1, share));
    return `#${[0, 1, 2].map((i) => Math.round(part(colour, i) * s + part(into, i) * (1 - s)).toString(16).padStart(2, '0')).join('')}`;
}
/** What is on or chosen is one colour wherever it is in the dialog: sol's teal. */
export const SETTINGS_ON = BELL_COLOURS[4];
/** That colour deep enough for the dialog's pale words to stand on it: a chosen card keeps its words and its drawing as they are, and is not turned dark on bright. */
export const SETTINGS_ON_DEEP = mixed(SETTINGS_ON, SETTINGS_INK, 0.62);
/** All the dialog's own properties: the bells' colours, --on and --on-deep. */
export const settingsProperties = (): [string, string][] => [...bellProperties(), ['--on', SETTINGS_ON], ['--on-deep', SETTINGS_ON_DEEP]];
