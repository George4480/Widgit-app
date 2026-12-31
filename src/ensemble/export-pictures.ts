// The pictures on the Export sheet's tiles: what each file is, before its word is read (src/ensemble/export-sheet.ts). They
// come with the sheet and not with the page, which has no use for them. As the page's own are (pictures.ts, which says
// more), each is the app's own picture where the app has one, and is drawn here in the set's own manner where it has not.
//
// Pure: strings, no page.

import type { Offer } from '../teach/arrangement-resources';
import { pictureMarkup, svg } from './pictures';

/** A PDF, as See Song and Notation have it: the app's own drawing (its `pi-pdf`, resource-creator/index.html). */
export const PDF = '<path d="M14 5h24l15 15v37a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="#fff"/><path d="M38 5v15h15"/><rect x="11" y="34" width="43" height="15" rx="2.5" fill="#d55e00"/><path d="M18 41.5h6M29 41.5h6M40 41.5h6" stroke="#fff" stroke-width="3.2"/>';

/**
 * A video of part of what is heard: the film, as See Song's own two kinds of video have it, with what is heard in a badge
 * over it. The badge is larger than theirs, so that a speaker is told from one that is crossed at the size of a tile.
 */
const videoOf = (heard: string): string => `<rect x="4" y="20" width="46" height="30" rx="4" fill="#3d3a7a"/><path d="M4 9l42-8 3 13-42 8z" fill="#fff"/><path d="M15 8l6 12M26 6l6 12M37 4l6 12" stroke-width="5"/>`
    + `<circle cx="43.1" cy="43.1" r="20.5" fill="#fff" stroke-width="2.1"/><g transform="translate(26.2 26.2) scale(.53)">${heard}</g>`;

/** Drawn here, where the app has none: each stands in until the owner has supplied one (pictures.ts). A video of one part by itself; and of the piece without that part's sound. */
export const STAND_INS = {
    alone: videoOf(`<path d="M8 24h11l16-13v42L19 40H8z" fill="#c7c3ff" stroke-width="4.5"/><path d="M45 20c6 5 6 19 0 24" stroke="#4f46e5" stroke-width="5"/>`),
    without: videoOf(`<path d="M6 24h11l16-13v42L17 40H6z" fill="#c7c3ff" stroke-width="4.5"/><path d="M42 24l16 16M58 24L42 40" stroke="#1b1740" stroke-width="11"/><path d="M42 24l16 16M58 24L42 40" stroke="#d55e00" stroke-width="5"/>`),
} as const;

/** The picture of each file, as markup, by the word under it. */
export const FILE_PICTURES: Readonly<Record<Offer['word'], string>> = {
    Video: pictureMarkup('video'), Alone: svg(STAND_INS.alone), Without: svg(STAND_INS.without), PDF: svg(PDF),
};
