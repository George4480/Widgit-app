// The app's own pictures, for the pages that have not got the app's sprite. See Song's page and the Create pages keep the
// set at the top of resource-creator/index.html (src/ui/pictograms.ts); the start menu, the Resources page and the
// Ensemble page are apart from them, so the few these use are written out here, each under the name it has there (`pi-`
// and the name). test/unit/app-pictures.test.ts holds every one to the drawing it is a copy of, so that one idea is one
// picture wherever it is met. (The start menu is read before any script runs, so its one is written out in index.html;
// the same test holds it to this.)
//
// Decoration, every one: each stands beside the word that names the control, and none is read out.
//
// Pure: strings, no page.

export const APP_PICTURES = {
    out: `<path d="M36 8h16a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H36z" fill="#c7c3ff"/><path d="M46 25H26V14L6 32l20 18V39h20z" fill="#56b4e9"/>`,
    prev: `<g transform="translate(64 0) scale(-1 1)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`,
    next: `<path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/>`,
    up: `<g transform="rotate(-90 32 32)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`,
    down: `<g transform="rotate(90 32 32)"><path d="M8 24h26V10l24 22-24 22V40H8z" fill="#56b4e9"/></g>`,
    undo: `<path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#1b1740" stroke-width="12"/><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#56b4e9" stroke-width="5.6"/><path d="M5 26l19-15v30z" fill="#56b4e9"/>`,
    redo: `<g transform="translate(64 0) scale(-1 1)"><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#1b1740" stroke-width="12"/><path d="M52 52V40a14 14 0 0 0-14-14H25" stroke="#56b4e9" stroke-width="5.6"/><path d="M5 26l19-15v30z" fill="#56b4e9"/></g>`,
    restart: `<path d="M50 36a18 18 0 1 1-8-17" stroke="#1b1740" stroke-width="10"/><path d="M50 36a18 18 0 1 1-8-17" stroke="#d55e00" stroke-width="4.2"/><path d="M36 6l16 3-3 16z" fill="#d55e00"/>`,
    play: `<path d="M15 7l42 25-42 25z" fill="#009e73"/>`,
    pause: `<rect x="12" y="9" width="14" height="46" rx="3" fill="#56b4e9"/><rect x="38" y="9" width="14" height="46" rx="3" fill="#56b4e9"/>`,
    stop: `<rect x="12" y="12" width="40" height="40" rx="5" fill="#d55e00"/>`,
    rewind: `<rect x="7" y="9" width="8" height="46" rx="2" fill="#1b1740"/><path d="M57 9v46L19 32z" fill="#56b4e9"/>`,
    save: `<path d="M10 7h37l9 9v38a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z" fill="#56b4e9"/><path d="M17 7v16h28V7" fill="#fff"/><path d="M38 11v8" stroke-width="3.6"/><path d="M15 57V38h34v19" fill="#fff"/><path d="M22 45h20M22 51h13" stroke-width="2.4"/>`,
    load: `<path d="M5 17a3 3 0 0 1 3-3h15l6 7h25a3 3 0 0 1 3 3v9H5z" fill="#e69f00"/><path d="M5 55l8-26h47l-8 26z" fill="#f0e442"/>`,
    add: `<path d="M25 8h14v17h17v14H39v17H25V39H8V25h17z" fill="#009e73"/>`,
    bin: `<path d="M14 19l3.4 37a3 3 0 0 0 3 2.8h23.2a3 3 0 0 0 3-2.8L50 19z" fill="#56b4e9"/><path d="M9 19h46"/><path d="M24 19v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M26 29v21M38 29v21" stroke-width="2.8"/>`,
    clear: `<path d="M16 16l32 32M48 16L16 48" stroke="#1b1740" stroke-width="13"/><path d="M16 16l32 32M48 16L16 48" stroke="#d55e00" stroke-width="6.4"/>`,
    check: `<path d="M12 33l14 14 26-30" stroke="#1b1740" stroke-width="13"/><path d="M12 33l14 14 26-30" stroke="#009e73" stroke-width="6.6"/>`,
    'zoom-out': `<path d="M41 41l15 15" stroke="#1b1740" stroke-width="13"/><path d="M41 41l15 15" stroke="#e69f00" stroke-width="6.4"/><circle cx="26" cy="26" r="17.5" fill="#e6f4ff"/><path d="M18 26h16" stroke-width="4.4"/>`,
    'zoom-in': `<path d="M41 41l15 15" stroke="#1b1740" stroke-width="13"/><path d="M41 41l15 15" stroke="#e69f00" stroke-width="6.4"/><circle cx="26" cy="26" r="17.5" fill="#e6f4ff"/><path d="M18 26h16M26 18v16" stroke-width="4.4"/>`,
    speaker: `<path d="M8 24h11l16-13v42L19 40H8z" fill="#c7c3ff"/><path d="M43 23c4 3 4 15 0 18" stroke="#4f46e5"/><path d="M50 15c9 8 9 26 0 34" stroke="#4f46e5"/>`,
    steady: `<path d="M32 48C22 40 15 34 15 26a8.5 8.5 0 0 1 17-3 8.5 8.5 0 0 1 17 3C49 34 42 40 32 48z" fill="#d55e00"/><path d="M8 20c-4.5 7-4.5 17 0 24M56 20c4.5 7 4.5 17 0 24" stroke="#4f46e5" stroke-width="4"/>`,
    'count-in': `<g stroke="none" fill="#1b1740" font-family="Andika, sans-serif" font-weight="700" font-size="35" text-anchor="middle"><text x="16" y="29">1</text><text x="48" y="29">2</text><text x="16" y="60">3</text><text x="48" y="60">4</text></g>`,
    flag: `<path d="M15 5v54"/><path d="M15 8h37l-8 12 8 12H15z" fill="#009e73"/>`,
    'flag-end': `<path d="M15 5v54"/><path d="M15 8h37l-8 12 8 12H15z" fill="#fff"/><path d="M15 8h37l-8 12 8 12H15z" fill="none"/><rect x="19" y="12" width="8" height="8" fill="#1b1740" stroke="none"/><rect x="35" y="12" width="8" height="8" fill="#1b1740" stroke="none"/><rect x="27" y="20" width="8" height="8" fill="#1b1740" stroke="none"/>`,
    film: `<rect x="6" y="26" width="52" height="32" rx="4" fill="#3d3a7a"/><path d="M27 34v16l14-8z" fill="#fff" stroke-width="2.4"/><path d="M6 13l47-9 3.5 14-47 9z" fill="#fff"/><path d="M17 11.5l6.5 14M29 9.2l6.5 14M41 7l6.5 14" stroke-width="5.6"/><path d="M6 13l47-9 3.5 14-47 9z" fill="none"/>`,
    runner: `<circle cx="38" cy="11" r="6.5" fill="#f4d6b0"/><path d="M36 18l-6 21M36 24l12 7M36 24l-12 4M30 39l15 6 1 12M30 39l-13 11-10-1" stroke-width="4.6"/>`,
} as const;

export type AppPicture = keyof typeof APP_PICTURES;

/** The set's own way of drawing: a bold outline and flat colour. */
export const DRAWN = 'fill="none" stroke="#1b1740" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';

/** A picture of the app's, as markup. */
export function appPicture(name: AppPicture): string {
    return `<svg class="app-pic" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g ${DRAWN}>${APP_PICTURES[name]}</g></svg>`;
}
