// The start menu's pages. The menu and the Pitch and Notation pages are three views of one page: the address's
// hash says which is shown (#pitch, #notation; anything else is the menu). Rhythm has no page: its tile opens the board maker, so a link to an area is an
// ordinary link, Back and Forward work, and an area's page can be opened directly. No framework: the
// views are sections of index.html, and this only shows one of them, sets the title and moves the focus.

import { inject as injectVercelAnalytics } from '@vercel/analytics';

export type View = 'menu' | 'pitch' | 'notation';

// In the menu's order (Notation, Pitch; Rhythm and See Song are the app, not views of this page).
const AREAS: readonly View[] = ['notation', 'pitch'];

/** The view an address's hash asks for: an area's name (any case), else the menu. */
export function viewFor(hash: string): View {
    let name = hash.replace(/^#/, '');
    try { name = decodeURIComponent(name); } catch { /* a malformed escape names no area */ }
    const area = AREAS.find((a) => a === name.toLowerCase());
    return area ?? 'menu';
}

/** What the tab says for each view. The menu keeps the site's own title (see the page's <head>). */
export const TITLES: Record<View, string> = {
    menu: 'See Song — symbol karaoke maker',
    pitch: 'Pitch — See Song',
    notation: 'Notation — See Song',
};

function show(view: View, moveFocus: boolean): void {
    for (const name of ['menu', ...AREAS] as View[]) {
        const section = document.getElementById(`view-${name}`);
        if (section) section.hidden = name !== view;
    }
    // index.html marked <html> from the address for the first paint; this keeps the mark true as the view changes.
    document.documentElement.setAttribute('data-view', view);
    document.title = TITLES[view];
    // A new view starts at its heading, so a screen reader reads where it is. Not on first load.
    if (moveFocus) document.querySelector<HTMLElement>(`#view-${view} h1`)?.focus();
}

if (typeof document !== 'undefined' && document.getElementById('view-menu')) {
    // The menu is the site's front door, so its visits are counted as the app's are (a no-op away from Vercel).
    injectVercelAnalytics();
    // An old link to the Rhythm page goes to the board maker that replaced it.
    if (location.hash.replace(/^#/, '').toLowerCase() === 'rhythm') location.replace('/resource-creator-rhythm/');
    show(viewFor(location.hash), false);
    window.addEventListener('hashchange', () => show(viewFor(location.hash), true));
}
