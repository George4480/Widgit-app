// The three sections' own pictures: the ones on their cards on the start menu (index.html names the same files). A way
// back to a section carries its picture, as a way across carries its door's (doors.ts): one picture for one place.
// The owner, 23 December 2026, of the words "Back to Rhythm" on a Resources page: "why are these not the rhythm logo?".

import rhythm from './icons/rhythm.png?url';
import notation from './icons/notation.png?url';
import pitch from './icons/pitch.png?url';

/** Each section's picture, as an address the page can show. */
export const SECTION_PICTURES: Readonly<Record<'rhythm' | 'pitch' | 'notation', string>> = { rhythm, pitch, notation };
