// The three sections' own pictures: the ones on their cards on the start menu (index.html names the same files). A way
// back to a section carries its picture, as a way across carries its door's (doors.ts): one picture for one place, and
// not the section's name in words alone.

import rhythm from './icons/rhythm.png?url';
import notation from './icons/notation.png?url';
import pitch from './icons/pitch.png?url';
import ensemble from './icons/ensemble.png?url';

/** Each section's picture, as an address the page can show. */
export const SECTION_PICTURES: Readonly<Record<'rhythm' | 'pitch' | 'notation', string>> = { rhythm, pitch, notation };
/** The Ensemble page's own (it is no section of the start menu), for a way back to it. */
export const ENSEMBLE_PICTURE: string = ensemble;
