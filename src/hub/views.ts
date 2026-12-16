// The start menu's pages. The menu and the Notation page are two views of one page: the address's
// hash says which is shown (#notation; anything else is the menu). Rhythm and Pitch have no page: their tiles open their board makers, so a link to an area is an
// ordinary link, Back and Forward work, and an area's page can be opened directly. No framework: the
// views are sections of index.html, and this only shows one of them, sets the title and moves the focus.

import { inject as injectVercelAnalytics } from '@vercel/analytics';

export type View = 'menu' | 'notation';

// The areas that have a page of their own (Rhythm and Pitch open the app's board makers; See Song is the app).
const AREAS: readonly View[] = ['notation'];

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
    // An old link to the Rhythm or Pitch page goes to the board maker that replaced it.
    const old = location.hash.replace(/^#/, '').toLowerCase();
    if (old === 'rhythm' || old === 'pitch') location.replace(`/resource-creator-${old}/`);
    show(viewFor(location.hash), false);
    window.addEventListener('hashchange', () => show(viewFor(location.hash), true));
}
