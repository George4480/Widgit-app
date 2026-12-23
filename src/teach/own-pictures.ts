// What a board of cards says once pictures of the person's own have been put on it (index.tsx, addOwnPictures): where
// they went, which pages were added to hold them, and which files could not be read as pictures. Several can be chosen
// at once, so what is said has to cover pictures that went to a page that is not on show. Pure: no page.

export interface OwnPicturesDone {
    /** Where each picture went, in the order chosen: its page and its slot, both from 1. */
    readonly placed: readonly { readonly page: number; readonly slot: number }[];
    /** How many slots a page has. */
    readonly slots: number;
    /** How many pages the board had before the pictures, and has with them. */
    readonly pagesBefore: number;
    readonly pagesNow: number;
    /** The page on show afterwards, from 1. */
    readonly shown: number;
    /** The files that could not be read as pictures, by name, in the order chosen. */
    readonly unread: readonly string[];
}

/** A file's name as it is said: nothing that is not text, and no longer than a line can carry. */
const said = (name: string): string => {
    const plain = name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || 'A file with no name';
    return plain.length > 40 ? `${plain.slice(0, 39)}…` : plain;
};

/** "a", "a and b", "a, b and c". */
const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** The files that were not pictures: each by name up to three, and the rest by their count. */
export function unreadSaid(unread: readonly string[]): string {
    if (unread.length === 0) return '';
    if (unread.length === 1) return `${said(unread[0])} could not be read as a picture.`;
    const named = unread.slice(0, 3).map(said);
    const more = unread.length - named.length;
    return `${unread.length} files could not be read as pictures: ${more > 0 ? `${named.join(', ')} and ${more} more` : listed(named)}.`;
}

/**
 * What is said, and whether it is put in sight as well as read out. One picture is said as a card is: its slot, and its
 * page when the board has more than one. Several are counted, by page when they went to more than one. It is put in
 * sight when something happened that the page on show does not show: a file left out, a picture on another page, a
 * page added.
 */
export function ownPicturesSaid(done: OwnPicturesDone): { readonly text: string; readonly inSight: boolean } {
    const { placed, unread } = done;
    const pageSaid = (page: number) => `${page > done.pagesBefore ? 'new page' : 'page'} ${page}`;
    const parts: string[] = [];
    if (placed.length === 1) {
        parts.push(`Picture placed in slot ${placed[0].slot} of ${done.slots}${done.pagesNow > 1 ? `, ${pageSaid(placed[0].page)}` : ''}.`);
    } else if (placed.length > 1) {
        const pages = [...new Set(placed.map((p) => p.page))];
        const count = (page: number) => placed.filter((p) => p.page === page).length;
        if (pages.length === 1) parts.push(`${placed.length} pictures placed${done.pagesNow > 1 ? ` on ${pageSaid(pages[0])}` : ''}.`);
        else parts.push(`${placed.length} pictures placed: ${listed(pages.map((page) => `${count(page)} on ${pageSaid(page)}`))}.`);
    }
    if (unread.length > 0) parts.push(unreadSaid(unread));
    const elsewhere = placed.some((p) => p.page !== done.shown) || done.pagesNow > done.pagesBefore;
    return { text: parts.join(' '), inSight: unread.length > 0 || elsewhere };
}
