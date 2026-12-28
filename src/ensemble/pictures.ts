// The Ensemble page's pictures: what each of its controls is, before its word is read (src/ensemble/page.ts puts them on
// tiles). They are of three kinds, and an idea that has a picture anywhere in the app has the same one here:
//
//   - the owner's own, supplied for these controls (28 December 2026): Ensemble itself, everyone, the tempo, the beats in a
//     bar, the settings, and repeating. They are pictures of dots, cut by docs/brand/make-button-pictures.py;
//   - the app's own set, as the See Song page and the Create pages have it (Undo, Save, Play and so on). That page keeps
//     them in a sprite of its own, which this page has not got, so they are written out here, and
//     test/unit/ensemble-pictures.test.ts holds each the same as the one it is a copy of;
//   - a few the app had no picture for, drawn here in the set's own manner. Each stands in until the owner has supplied
//     one. A picture of theirs takes its place as these six did: its file in ./pictures/, its import and its entry in
//     LOGOS here, and its record in src/art/PROVENANCE.json; and the drawing it takes the place of comes out.
//
// Decoration, every one: each stands beside the word that names it, and none is read out. An image is not to be dragged by
// itself, since a picture dragged carries its file, and this page takes a file let go on it as a board.
//
// Pure: strings, no page.

import ensemble from '../hub/icons/ensemble.png?url';
import beats from './pictures/beats.png?url';
import everyone from './pictures/everyone.png?url';
import repeat from './pictures/repeat.png?url';
import settings from './pictures/settings.png?url';
import tempo from './pictures/tempo.png?url';

/** The owner's own. */
const LOGOS = { ensemble, everyone, tempo, beats, settings, repeat } as const;

/** The app's own set: what each is called there (`pi-` and the name, in resource-creator/index.html), and its drawing. */
export const FROM_THE_APP = {
    // Back to the start menu, as See Song's own way back has it.
    menu: ['out', `<path d="M36 8h16a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H36z" fill="#c7c3ff"/><path d="M46 25H26V14L6 32l20 18V39h20z" fill="#56b4e9"/>`],
    undo: ['undo', `<path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#1b1740" stroke-width="12"/><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#56b4e9" stroke-width="5.6"/><path d="M5 26l19-15v30z" fill="#56b4e9"/>`],
    redo: ['redo', `<g transform="translate(64 0) scale(-1 1)"><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#1b1740" stroke-width="12"/><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#56b4e9" stroke-width="5.6"/><path d="M5 26l19-15v30z" fill="#56b4e9"/></g>`],
    // A piece's own file. (The folder is Load on the pages that make a board.)
    save: ['save', `<path d="M10 7h37l9 9v38a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z" fill="#56b4e9"/><path d="M17 7v16h28V7" fill="#fff"/><path d="M38 11v8" stroke-width="3.6"/><path d="M15 57V38h34v19" fill="#fff"/><path d="M22 45h20M22 51h13" stroke-width="2.4"/>`],
    open: ['load', `<path d="M5 17a3 3 0 0 1 3-3h15l6 7h25a3 3 0 0 1 3 3v9H5z" fill="#e69f00"/><path d="M5 55l8-26h47l-8 26z" fill="#f0e442"/>`],
    add: ['add', `<path d="M25 8h14v17h17v14H39v17H25V39H8V25h17z" fill="#009e73"/>`],
    // Playing the piece, and the beat shown.
    play: ['play', `<path d="M15 7l42 25-42 25z" fill="#009e73"/>`],
    pause: ['pause', `<rect x="12" y="9" width="14" height="46" rx="3" fill="#56b4e9"/><rect x="38" y="9" width="14" height="46" rx="3" fill="#56b4e9"/>`],
    rewind: ['rewind', `<rect x="7" y="9" width="8" height="46" rx="2" fill="#1b1740"/><path d="M57 9v46L19 32z" fill="#56b4e9"/>`],
    back: ['prev', `<g transform="translate(64 0) scale(-1 1)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`],
    next: ['next', `<path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/>`],
    // How much of the piece is in view.
    smaller: ['zoom-out', `<path d="M41 41l15 15" stroke="#1b1740" stroke-width="13"/><path d="M41 41l15 15" stroke="#e69f00" stroke-width="6.4"/><circle cx="26" cy="26" r="17.5" fill="#e6f4ff"/><path d="M18 26h16" stroke-width="4.4"/>`],
    larger: ['zoom-in', `<path d="M41 41l15 15" stroke="#1b1740" stroke-width="13"/><path d="M41 41l15 15" stroke="#e69f00" stroke-width="6.4"/><circle cx="26" cy="26" r="17.5" fill="#e6f4ff"/><path d="M18 26h16M26 18v16" stroke-width="4.4"/>`],
    // What is set once for a piece: counted in, one, two, three, four; and where it ends.
    countIn: ['count-in', `<g stroke="none" fill="#1b1740" font-family="Andika, sans-serif" font-weight="700" font-size="35" text-anchor="middle"><text x="16" y="29">1</text><text x="48" y="29">2</text><text x="16" y="60">3</text><text x="48" y="60">4</text></g>`],
    ends: ['flag-end', `<path d="M15 5v54"/><path d="M15 8h37l-8 12 8 12H15z" fill="#fff"/><path d="M15 8h37l-8 12 8 12H15z" fill="none"/><rect x="19" y="12" width="8" height="8" fill="#1b1740" stroke="none"/><rect x="35" y="12" width="8" height="8" fill="#1b1740" stroke="none"/><rect x="27" y="20" width="8" height="8" fill="#1b1740" stroke="none"/>`],
    // The steady beat: a heart beating. (Practise the rhythm has it too. It and the count-in stand in, as those under this
    // list do, until the owner has supplied them.)
    steady: ['steady', `<path d="M32 48C22 40 15 34 15 26a8.5 8.5 0 0 1 17-3 8.5 8.5 0 0 1 17 3C49 34 42 40 32 48z" fill="#d55e00"/><path d="M8 20c-4.5 7-4.5 17 0 24M56 20c4.5 7 4.5 17 0 24" stroke="#4f46e5" stroke-width="4"/>`],
    // One part: where it comes in, how loud it is; the ways to move it or take it out; and shutting its settings.
    comesIn: ['flag', `<path d="M15 5v54"/><path d="M15 8h37l-8 12 8 12H15z" fill="#009e73"/>`],
    loud: ['speaker', `<path d="M8 24h11l16-13v42L19 40H8z" fill="#c7c3ff"/><path d="M43 23c4 3 4 15 0 18" stroke="#4f46e5"/><path d="M50 15c9 8 9 26 0 34" stroke="#4f46e5"/>`],
    up: ['up', `<g transform="rotate(-90 32 32)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`],
    down: ['down', `<g transform="rotate(90 32 32)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`],
    remove: ['bin', `<path d="M14 19l3.4 37a3 3 0 0 0 3 2.8h23.2a3 3 0 0 0 3-2.8L50 19z" fill="#56b4e9"/><path d="M9 19h46"/><path d="M24 19v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M26 29v21M38 29v21" stroke-width="2.8"/>`],
    close: ['clear', `<path d="M16 16l32 32M48 16L16 48" stroke="#1b1740" stroke-width="13"/><path d="M16 16l32 32M48 16L16 48" stroke="#d55e00" stroke-width="6.4"/>`],
} as const;

/** A piece in its lanes, as the app draws the lanes among its video styles: wider than the rest. */
export const LANES = ['pi-pm-lanes', `<rect x="2" y="2" width="92" height="56" rx="7" fill="#f0f8ff"/><path d="M6 20.7H90M6 39.3H90" stroke="#8a87a8" stroke-width="1.4" stroke-dasharray="3.5 2.5"/><rect x="7" y="8.85" width="11" height="5" rx="2.5" fill="#1b1740" stroke="none"/><rect x="7" y="27.5" width="11" height="5" rx="2.5" fill="#1b1740" stroke="none"/><rect x="7" y="46.15" width="11" height="5" rx="2.5" fill="#1b1740" stroke="none"/><rect x="31" y="6.85" width="9" height="9" rx="2.0" fill="#c7c3ff" stroke-width="1.6" opacity="0.45"/><rect x="46.3" y="4.85" width="13" height="13" rx="2.9" fill="#c7c3ff" stroke="#4f46e5" stroke-width="2.4"/><rect x="62" y="6.85" width="9" height="9" rx="2.0" fill="#c7c3ff" stroke-width="1.6" opacity="0.75"/><rect x="73.5" y="7.35" width="8" height="8" rx="1.8" fill="#c7c3ff" stroke-width="1.6" opacity="0.55"/><path d="M22 25.6H90M22 27.8H90M22 30H90M22 32.2H90M22 34.4H90" stroke-width="0.9"/><rect x="48.3" y="22.5" width="9" height="15" rx="1.6" fill="#ffe27a" stroke="#d9a400" stroke-width="1.6"/><ellipse cx="36" cy="32.2" rx="1.9" ry="1.4" transform="rotate(-20 36 32.2)" fill="#1b1740" stroke="none"/><ellipse cx="44" cy="31.1" rx="1.9" ry="1.4" transform="rotate(-20 44 31.1)" fill="#1b1740" stroke="none"/><ellipse cx="52.8" cy="28.9" rx="1.9" ry="1.4" transform="rotate(-20 52.8 28.9)" fill="#1b1740" stroke="none"/><ellipse cx="61" cy="27.8" rx="1.9" ry="1.4" transform="rotate(-20 61 27.8)" fill="#1b1740" stroke="none"/><ellipse cx="69" cy="30" rx="1.9" ry="1.4" transform="rotate(-20 69 30)" fill="#1b1740" stroke="none"/><ellipse cx="77" cy="31.1" rx="1.9" ry="1.4" transform="rotate(-20 77 31.1)" fill="#1b1740" stroke="none"/><ellipse cx="85" cy="32.2" rx="1.9" ry="1.4" transform="rotate(-20 85 32.2)" fill="#1b1740" stroke="none"/><rect x="31" y="44.15" width="9" height="9" rx="2.0" fill="#ffffff" stroke-width="1.6" opacity="0.45"/><circle cx="35.5" cy="48.65" r="2.7" fill="#f04e5d" stroke="none" opacity="0.45"/><rect x="46.3" y="42.15" width="13" height="13" rx="2.9" fill="#ffffff" stroke="#4f46e5" stroke-width="2.4"/><circle cx="52.8" cy="48.65" r="3.9" fill="#fe9033" stroke="none" opacity="1"/><rect x="62" y="44.15" width="9" height="9" rx="2.0" fill="#ffffff" stroke-width="1.6" opacity="0.75"/><circle cx="66.5" cy="48.65" r="2.7" fill="#fcc641" stroke="none" opacity="0.75"/><rect x="73.5" y="44.65" width="8" height="8" rx="1.8" fill="#ffffff" stroke-width="1.6" opacity="0.55"/><circle cx="77.5" cy="48.65" r="2.4" fill="#f04e5d" stroke="none" opacity="0.55"/>`] as const;

/** Drawn here, where the app has none. */
export const STAND_INS = {
    // A new piece: a blank page and a plus.
    new: `<path d="M16 5h22l13 13v38a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" fill="#fff"/><path d="M38 5v13h13"/><path d="M27.5 27h9v8.5H45v9h-8.5V53h-9v-8.5H19v-9h8.5z" fill="#009e73"/>`,
    // The whole piece in the window: an arrow from side to side of a frame.
    fit: `<rect x="4" y="11" width="56" height="42" rx="5" fill="#fff"/><path d="M11 32l11-10v6h20v-6l11 10-11 10v-6H22v6z" fill="#56b4e9"/>`,
    // What else can be done with a part: three dots, as a menu is on any device.
    more: `<circle cx="11.5" cy="32" r="7.5" fill="#56b4e9"/><circle cx="32" cy="32" r="7.5" fill="#56b4e9"/><circle cx="52.5" cy="32" r="7.5" fill="#56b4e9"/>`,
    // How a part is shown: an eye, as the Resources pages' teaching settings have for what is seen.
    shown: `<path d="M5 32S15 14 32 14 59 32 59 32 49 50 32 50 5 32 5 32z" fill="#fff"/><circle cx="32" cy="32" r="9.5" fill="#56b4e9"/><circle cx="32" cy="32" r="3" fill="#1b1740" stroke="none"/>`,
    // A second one of the same.
    copy: `<rect x="7" y="7" width="35" height="35" rx="5" fill="#fff"/><rect x="22" y="22" width="35" height="35" rx="5" fill="#56b4e9"/>`,
    // A part that is not heard now: the speaker, crossed.
    notHeard: `<path d="M6 24h11l16-13v42L17 40H6z" fill="#c7c3ff"/><path d="M42 24l16 16M58 24L42 40" stroke="#1b1740" stroke-width="10"/><path d="M42 24l16 16M58 24L42 40" stroke="#d55e00" stroke-width="4.6"/>`,
} as const;

export type Picture = keyof typeof LOGOS | keyof typeof FROM_THE_APP | keyof typeof STAND_INS | 'lanes';

/** The set's own way of drawing: a bold outline and flat colour. */
export const DRAWN = 'fill="none" stroke="#1b1740" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
const svg = (box: string, body: string): string => `<svg class="ens-pic" viewBox="${box}" aria-hidden="true" focusable="false"><g ${DRAWN}>${body}</g></svg>`;

/** A picture, as markup. */
export function pictureMarkup(name: Picture): string {
    if (Object.hasOwn(LOGOS, name)) return `<img class="ens-pic" src="${LOGOS[name as keyof typeof LOGOS]}" alt="" draggable="false">`;
    if (name === 'lanes') return svg('0 0 96 60', LANES[1]);
    if (Object.hasOwn(FROM_THE_APP, name)) return svg('0 0 64 64', FROM_THE_APP[name as keyof typeof FROM_THE_APP][1]);
    return svg('0 0 64 64', STAND_INS[name as keyof typeof STAND_INS]);
}
