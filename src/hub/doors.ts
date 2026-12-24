// The two doors of a section's page on the start menu, Resources and Create, as drawings: one drawing for one place,
// wherever a link leads there. A person who has pressed a door knows its picture, and finds the way across by it.
//
// - The start menu draws them on its doors (index.html). They are written out there, since that page is read before any
//   script runs; test/unit/doors.test.ts holds the two the same.
// - The Resources page draws Create's on its way across to Create (src/exercises/page.ts).
// - A Create page's way across to Resources has the same headphones and tick in the app page's own pictogram style
//   (pi-resources in resource-creator/index.html).
//
// Decoration: each stands beside the word that names the place, and is not read out. In the words' own colour.
//
// Pure: strings, no page.

export const DOOR_PICTURES = {
    /** Resources, the ready-made activities: headphones and a tick. */
    resources: '<svg class="pic" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><path d="M24 70V60a36 36 0 0 1 72 0v10" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/><rect x="16" y="64" width="22" height="38" rx="9" fill="currentColor"/><rect x="82" y="64" width="22" height="38" rx="9" fill="currentColor"/><path d="M52 88l8 8 16-20" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    /** Create, a board of your own: cards in their rows, the next slot empty, and a plus. */
    create: '<svg class="pic" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><rect x="12" y="20" width="30" height="30" rx="6" fill="currentColor"/><rect x="45" y="20" width="30" height="30" rx="6" fill="currentColor"/><rect x="78" y="20" width="30" height="30" rx="6" fill="currentColor"/><rect x="12" y="56" width="30" height="30" rx="6" fill="currentColor"/><rect x="45" y="56" width="30" height="30" rx="6" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="7 5"/><path d="M93 62v40M73 82h40" stroke="currentColor" stroke-width="9" stroke-linecap="round"/></svg>',
} as const;

export type Door = keyof typeof DOOR_PICTURES;
